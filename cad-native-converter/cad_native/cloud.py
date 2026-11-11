"""MongoDB control records, private MinIO objects, and leased CAD worker.

Imported only in account/storage mode; original offline reader needs no SDKs.
"""
import base64
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import hashlib
import hmac
from http.cookies import SimpleCookie
import io
import json
import logging
import os
from pathlib import Path
import re
import secrets
import smtplib
import struct
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import parse_qs, quote, urlsplit
import uuid

from minio import Minio
from minio.error import S3Error
from minio.commonconfig import ENABLED, Filter
from minio.lifecycleconfig import LifecycleConfig, Rule, Expiration
from pymongo import MongoClient, ReturnDocument
from pymongo.errors import DuplicateKeyError

from .conversion import preflight, sniff, request_signature
from .binary import DwgError
from .api_errors import ApiError
from .view import strict_json


def utc():
    return datetime.now(timezone.utc)


def stamp():
    return utc().isoformat()


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def password_hash(password):
    if not isinstance(password, str) or not 10 <= len(password) <= 256:
        fail(400, 'INVALID_PASSWORD', 'Mật khẩu cần từ 10 đến 256 ký tự.')
    salt = secrets.token_hex(16)
    value = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 600000)
    return f'pbkdf2-sha256$600000${salt}${value.hex()}'


def password_matches(password, encoded):
    if not isinstance(password, str) or len(password) > 256:
        return False
    try:
        _, rounds, salt, expected = encoded.split('$')
        actual = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), int(rounds)).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def fail(status, code, message):
    raise ApiError(status, code, message)


def totp_code(secret, step):
    """RFC 6238 time-based code (SHA-1, 6 digits, 30 s steps) as authenticator apps compute it."""
    key = base64.b32decode(secret + '=' * (-len(secret) % 8))
    mac = hmac.new(key, struct.pack('>Q', step), hashlib.sha1).digest()
    offset = mac[-1] & 15
    return '%06d' % ((struct.unpack('>I', mac[offset:offset+4])[0] & 0x7fffffff) % 1000000)


def totp_step(secret, code):
    """The time step a 6-digit code belongs to (one step of clock drift allowed), else None."""
    code = code.strip().replace(' ', '') if isinstance(code, str) else ''
    if not re.fullmatch(r'\d{6}', code):
        return None
    now = int(time.time()) // 30
    return next((step for step in (now - 1, now, now + 1) if hmac.compare_digest(totp_code(secret, step), code)), None)


def recovery_codes():
    return [secrets.token_hex(4) for _ in range(10)]


def shown_code(code):
    return f'{code[:4]}-{code[4:]}'


def iso(value):
    return value.isoformat() if isinstance(value, datetime) else value


USERNAME = re.compile(r'[a-z0-9][a-z0-9._-]{2,31}')


def public_user(user):
    result = {key: user[key] for key in ('id', 'name', 'email', 'verified')}
    result['username'] = user.get('username')
    result['hasPassword'] = bool(user.get('passwordHash'))
    result['identities'] = [{'provider': i['provider'], 'email': i.get('email'), 'linkedAt': i.get('linkedAt')}
                            for i in user.get('identities', [])]
    result['twoFactor'] = bool(user.get('totpEnabled'))
    result['recoveryCodesLeft'] = len(user.get('recoveryCodes', [])) if user.get('totpEnabled') else 0
    return result


def clean(record):
    return {key: value for key, value in record.items() if key != '_id'}


from .file_versions import FileVersions


class CloudStore(FileVersions):
    def __init__(self, max_upload=128*1024*1024, max_jobs=4, timeout=900, db=None, objects=None, signer=None, start=True):
        from .job_events import EventHub
        self.events=EventHub()
        self.max_upload, self.max_jobs, self.timeout = max_upload, max_jobs, timeout
        self.origin = os.environ.get('CAD_PUBLIC_ORIGIN', 'http://localhost:5173').rstrip('/')
        self.allowed_origins = {self.origin, *filter(None, os.environ.get('CAD_ALLOWED_ORIGINS', '').split(','))}
        self.secure_cookie = os.environ.get('CAD_COOKIE_SECURE', 'true').lower() == 'true'
        self.cookie_name = '__Host-cad_session' if self.secure_cookie else 'cad_session'
        self.client = None
        if db is None:
            uri = os.environ.get('CAD_MONGO_URI')
            if not uri:
                raise ValueError('Set CAD_MONGO_URI and MinIO settings, or use --local-storage for offline mode.')
            self.client = MongoClient(uri, tz_aware=True, serverSelectionTimeoutMS=5000)
            self.client.admin.command('ping')
            db = self.client[os.environ.get('CAD_MONGO_DATABASE', 'cad_native')]
        self.db = db
        self.bucket = os.environ.get('CAD_MINIO_BUCKET', 'cad-drawings')
        if objects is None:
            endpoint = os.environ['CAD_MINIO_ENDPOINT']
            options = dict(access_key=os.environ['CAD_MINIO_ACCESS_KEY'],
                           secret_key=os.environ['CAD_MINIO_SECRET_KEY'],
                           secure=os.environ.get('CAD_MINIO_SECURE', 'true').lower() == 'true',
                           region=os.environ.get('CAD_MINIO_REGION', 'us-east-1'))
            objects = Minio(endpoint, **options)
            signer = Minio(os.environ.get('CAD_MINIO_PUBLIC_ENDPOINT', endpoint), **options)
        self.objects, self.signer = objects, signer or objects
        if not objects.bucket_exists(self.bucket):
            objects.make_bucket(self.bucket)
        try:
            objects.get_bucket_lifecycle(self.bucket)
        except S3Error as error:
            if error.code != 'NoSuchLifecycleConfiguration':
                raise
            objects.set_bucket_lifecycle(self.bucket, LifecycleConfig([
                Rule(ENABLED, rule_filter=Filter(prefix='staging/'), rule_id='expire-staging', expiration=Expiration(days=1))
            ]))
        db.users.create_index('email', unique=True)
        db.users.create_index('id', unique=True)
        # One provider account signs in to at most one user; usernames are optional and unique.
        db.users.create_index([('identities.provider', 1), ('identities.subject', 1)], unique=True,
                              partialFilterExpression={'identities.subject': {'$type': 'string'}})
        db.users.create_index('username', unique=True, partialFilterExpression={'username': {'$type': 'string'}})
        db.sessions.create_index('expiresAt', expireAfterSeconds=0)
        db.tokens.create_index('expiresAt', expireAfterSeconds=0)
        db.limits.create_index('expiresAt', expireAfterSeconds=0)
        db.drawings.create_index('id', unique=True)
        db.drawings.create_index([('ownerId', 1), ('createdAt', -1), ('id', -1)])
        db.jobs.create_index('id', unique=True)
        db.jobs.create_index([('status', 1), ('leaseUntil', 1)])
        db.jobs.create_index([('sourceVersionId', 1), ('ownerId', 1)])
        db.jobs.create_index([('sourceVersionId',1),('formatTo',1),('requestHash',1)],unique=True,
            partialFilterExpression={'requestHash':{'$exists':True}})
        db.jobs.update_many({'generation':{'$exists':False}},{'$set':{'generation':0}})
        db.job_checkpoints.create_index([('jobId',1),('generation',1)],unique=True)
        from .cloud_checkpoints import fingerprint
        self.checkpoint_build=fingerprint()
        self.checkpoint_sweep_due=0.
        self.init_files()
        self.stopping = threading.Event()
        # Queued jobs wake the in-process worker instead of waiting for its idle poll.
        self.wake = threading.Event()
        self.dummy_hash = password_hash(secrets.token_urlsafe(24))
        self.thread = threading.Thread(target=self.work, daemon=True)
        if start:
            self.thread.start()

    def close(self):
        self.stopping.set()
        self.wake.set()
        if self.thread.is_alive():
            self.thread.join(timeout=15)
        if self.client:
            self.client.close()

    def ready(self):
        self.db.command('ping')
        return self.objects.bucket_exists(self.bucket) and self.thread.is_alive()

    def put_json(self, key, value):
        payload = json.dumps(value, ensure_ascii=False, allow_nan=False).encode()
        self.objects.put_object(self.bucket, key, io.BytesIO(payload), len(payload), content_type='application/json')

    def read_json(self, key):
        response = self.objects.get_object(self.bucket, key)
        try:
            return json.loads(response.read())
        finally:
            response.close()
            response.release_conn()

    def url(self, key):
        return self.signer.presigned_get_object(self.bucket, key, expires=timedelta(minutes=15))

    def session_cookie(self, token, days=7):
        secure = '; Secure' if self.secure_cookie else ''
        return f'{self.cookie_name}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={days*86400}{secure}'

    def user(self, handler):
        cookie = SimpleCookie()
        try:
            cookie.load(handler.headers.get('Cookie', ''))
        except Exception:
            fail(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập.')
        value = cookie.get(self.cookie_name)
        session = self.db.sessions.find_one({'_id': digest(value.value), 'expiresAt': {'$gt': utc()}}) if value else None
        user = self.db.users.find_one({'id': session['userId']}) if session else None
        if not user:
            fail(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập.')
        seen = session.get('lastSeenAt')
        if not isinstance(seen, datetime) or seen < utc() - timedelta(minutes=5):
            self.db.sessions.update_one({'_id': session['_id']}, {'$set': {'lastSeenAt': utc()}})
        handler.account_session = session
        return user

    def cookie_value(self, handler, name):
        cookie = SimpleCookie()
        try:
            cookie.load(handler.headers.get('Cookie', ''))
        except Exception:
            return None
        held = cookie.get(name)
        return held.value if held else None

    def short_cookie(self, name, value, seconds):
        name = f'__Host-{name}' if self.secure_cookie else name
        secure = '; Secure' if self.secure_cookie else ''
        return f'{name}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={seconds}{secure}'

    def start_two_factor(self, user, days, target='/files'):
        """Password or provider accepted; the session waits for the authenticator code (5 attempts, 5 minutes)."""
        token = secrets.token_urlsafe(32)
        self.db.tokens.insert_one({'_id': digest(token), 'kind': '2fa', 'userId': user['id'], 'days': days,
                                   'next': target, 'attempts': 0, 'expiresAt': utc()+timedelta(minutes=5)})
        return self.short_cookie('cad_2fa', token, 300)

    def second_factor(self, user, code):
        """A fresh authenticator code (each time step accepted once) or an unused recovery code, which is consumed."""
        if not user.get('totpEnabled') or not isinstance(code, str):
            return None
        step = totp_step(user['totpSecret'], code)
        if step is not None:
            fresh = self.db.users.find_one_and_update(
                {'id': user['id'], '$or': [{'totpLastStep': {'$exists': False}}, {'totpLastStep': {'$lt': step}}]},
                {'$set': {'totpLastStep': step}})
            return 'totp' if fresh else None
        recovery = code.strip().replace('-', '').replace(' ', '').lower()
        if re.fullmatch(r'[0-9a-f]{8}', recovery) and self.db.users.update_one(
                {'id': user['id'], 'recoveryCodes': digest(recovery)}, {'$pull': {'recoveryCodes': digest(recovery)}}).modified_count:
            return 'recovery'
        return None

    def delete_account(self, user):
        """Remove the user, every session/token, and tombstone all drawings so the worker purges their objects."""
        owner = user['id']
        live = [d['id'] for d in self.db.drawings.find({'ownerId': owner, 'status': {'$ne': 'deleted'}}, {'id': 1})]
        self.db.drawings.delete_many({'ownerId': owner, 'purged': True})
        self.db.drawings.update_many({'ownerId': owner}, {'$set': {'status': 'deleted', 'deletedAt': stamp(), 'accountDeleted': True}})
        self.fail_queued(owner, live)
        finished = [j['id'] for j in self.db.jobs.find({'ownerId': owner, 'status': {'$ne': 'running'}}, {'id': 1})]
        self.db.job_checkpoints.delete_many({'jobId': {'$in': finished}})
        self.db.jobs.delete_many({'id': {'$in': finished}})
        self.db.files.delete_many({'ownerId': owner})
        self.db.sessions.delete_many({'userId': owner})
        self.db.tokens.delete_many({'userId': owner})
        self.db.users.delete_one({'id': owner})

    def limit(self, key, count=10, seconds=900):
        window = int(time.time()) // seconds
        record = self.db.limits.find_one_and_update(
            {'_id': digest(f'{key}:{window}')},
            {'$inc': {'count': 1}, '$setOnInsert': {'expiresAt': utc()+timedelta(seconds=seconds*2)}},
            upsert=True, return_document=ReturnDocument.AFTER)
        if record['count'] > count:
            fail(429, 'RATE_LIMITED', 'Bạn thử quá nhiều lần. Vui lòng thử lại sau.')

    def body(self, handler):
        if handler.headers.get_content_type() != 'application/json':
            fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send application/json.')
        try:
            result = strict_json(handler.rfile.read(handler.content_length(65536)))
        except (ValueError, UnicodeError, DwgError):
            fail(400, 'INVALID_JSON', 'JSON không hợp lệ.')
        if not isinstance(result, dict):
            fail(400, 'INVALID_JSON', 'Expected JSON object.')
        return result

    def send_mail(self, to, subject, text):
        host = os.environ.get('CAD_SMTP_HOST')
        if not host:
            fail(503, 'EMAIL_UNAVAILABLE', 'Chưa cấu hình SMTP để gửi email.')
        message = EmailMessage()
        message['From'] = os.environ.get('CAD_SMTP_FROM', 'cad@localhost')
        message['To'] = to
        message['Subject'] = subject
        message.set_content(text)
        try:
            with smtplib.SMTP(host, int(os.environ.get('CAD_SMTP_PORT', '587')), timeout=10) as smtp:
                if os.environ.get('CAD_SMTP_TLS', 'true').lower() == 'true':
                    smtp.starttls()
                if os.environ.get('CAD_SMTP_USERNAME'):
                    smtp.login(os.environ['CAD_SMTP_USERNAME'], os.environ['CAD_SMTP_PASSWORD'])
                smtp.send_message(message)
        except Exception:
            logging.error('SMTP delivery failed')
            fail(503, 'EMAIL_UNAVAILABLE', 'Chưa gửi được email. Vui lòng thử lại.')

    def notify(self, user, subject, text):
        """Security notice (password, sign-in methods); never blocks the change it reports."""
        if not os.environ.get('CAD_SMTP_HOST'):
            return
        try:
            self.send_mail(user['email'], 'CAD Native - ' + subject,
                           f'{text}\n\nNếu không phải bạn thực hiện, hãy đặt lại mật khẩu ngay: {self.origin}/forgot-password\n')
        except ApiError:
            logging.warning('Security notification email not delivered')

    def mail_token(self, user, kind):
        if not os.environ.get('CAD_SMTP_HOST'):
            fail(503, 'EMAIL_UNAVAILABLE', 'Chưa cấu hình SMTP để gửi email.')
        token = secrets.token_urlsafe(32)
        self.db.tokens.insert_one({'_id': digest(token), 'userId': user['id'], 'kind': kind,
                                   'expiresAt': utc()+timedelta(minutes=30)})
        page = 'verify-email' if kind == 'verify' else 'reset-password'
        try:
            self.send_mail(user['email'], 'CAD Native - Xác minh email' if kind == 'verify' else 'CAD Native - Đặt lại mật khẩu',
                           f'Mở liên kết trong 30 phút:\n{self.origin}/{page}?token={quote(token)}\n')
        except ApiError:
            self.db.tokens.delete_one({'_id': digest(token)})
            raise

    def sign_in(self, user, days, handler=None):
        token = secrets.token_urlsafe(32)
        agent = handler.headers.get('User-Agent', '')[:300] if handler is not None else ''
        self.db.sessions.insert_one({'_id': digest(token), 'sid': uuid.uuid4().hex, 'userId': user['id'], 'userAgent': agent,
                                     'createdAt': utc(), 'lastSeenAt': utc(), 'expiresAt': utc()+timedelta(days=days)})
        return self.session_cookie(token, days)

    def auth(self, handler, action):
        method = handler.command
        if action == 'me' and method == 'GET':
            handler.json_response(200, public_user(self.user(handler)))
            return
        if action == 'providers' and method == 'GET':
            from .oauth import listing
            handler.json_response(200, {'providers': listing()})
            return
        if action == 'sessions' and method == 'GET':
            user = self.user(handler)
            items = []
            for session in self.db.sessions.find({'userId': user['id'], 'expiresAt': {'$gt': utc()}}):
                if not session.get('sid'):
                    session['sid'] = uuid.uuid4().hex
                    self.db.sessions.update_one({'_id': session['_id']}, {'$set': {'sid': session['sid']}})
                items.append({'id': session['sid'], 'current': session['_id'] == handler.account_session['_id'],
                              'userAgent': session.get('userAgent', ''), 'createdAt': iso(session.get('createdAt')),
                              'lastSeenAt': iso(session.get('lastSeenAt')), 'expiresAt': iso(session['expiresAt'])})
            items.sort(key=lambda item: (not item['current'], -(datetime.fromisoformat(item['lastSeenAt']).timestamp() if item['lastSeenAt'] else 0)))
            handler.json_response(200, {'items': items})
            return
        if method != 'POST':
            fail(405, 'METHOD_NOT_ALLOWED', 'POST required.')
        body = self.body(handler)
        self.limit('auth-ip:'+handler.client_address[0], 60)
        if action in ('register', 'login', 'forgot-password'):
            email = body.get('email', '')
            if action == 'login' and isinstance(email, str) and '@' not in email:
                # Sign in with the username chosen in account settings instead of the email.
                username = email.strip().lower()
                if not USERNAME.fullmatch(username):
                    fail(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.')
                self.limit('auth-email:'+username, 15)
                user = self.db.users.find_one({'username': username})
                email = None
            elif not isinstance(email, str) or not re.fullmatch(r'[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}', email.strip()):
                fail(400, 'INVALID_EMAIL', 'Email không hợp lệ.')
            else:
                email = email.strip().lower()
                self.limit('auth-email:'+email, 15)
                user = self.db.users.find_one({'email': email})
            if action == 'register':
                name = body.get('name', '')
                if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
                    fail(400, 'INVALID_NAME', 'Nhập họ tên tối đa 100 ký tự.')
                user = {'id': uuid.uuid4().hex, 'name': name.strip(), 'email': email,
                        'passwordHash': password_hash(body.get('password')), 'verified': False, 'createdAt': stamp()}
                try:
                    self.db.users.insert_one(user)
                except DuplicateKeyError:
                    fail(409, 'EMAIL_EXISTS', 'Email đã được đăng ký.')
                # Registration works before SMTP is configured; resend is explicit.
                sent = False
                if os.environ.get('CAD_SMTP_HOST'):
                    try:
                        self.mail_token(user, 'verify')
                        sent = True
                    except Exception:
                        logging.warning('Verification email pending for new account')
                handler.json_response(201, {'user': public_user(user), 'verificationSent': sent})
                return
            if action == 'forgot-password':
                if not os.environ.get('CAD_SMTP_HOST'):
                    fail(503, 'EMAIL_UNAVAILABLE', 'Chưa cấu hình SMTP để gửi email.')
                if user:
                    self.mail_token(user, 'reset')
                handler.json_response(200, {'message': 'Nếu email đã đăng ký, bạn sẽ nhận được liên kết đặt lại mật khẩu.'})
                return
            # Accounts created through Google/GitHub/Facebook have no password until one is set.
            valid = password_matches(body.get('password'), (user or {}).get('passwordHash') or self.dummy_hash)
            if not user or not user.get('passwordHash') or not valid:
                fail(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng.')
            days = 30 if body.get('remember') is True else 1
            if user.get('totpEnabled'):
                handler.response_cookie = self.start_two_factor(user, days)
                handler.json_response(200, {'twoFactorRequired': True})
                return
            handler.response_cookie = self.sign_in(user, days, handler)
            handler.json_response(200, public_user(user))
            return
        if action == 'login-2fa':
            held = self.cookie_value(handler, '__Host-cad_2fa' if self.secure_cookie else 'cad_2fa')
            record = self.db.tokens.find_one_and_update(
                {'_id': digest(held), 'kind': '2fa', 'expiresAt': {'$gt': utc()}, 'attempts': {'$lt': 5}},
                {'$inc': {'attempts': 1}}, return_document=ReturnDocument.AFTER) if held else None
            user = self.db.users.find_one({'id': record['userId']}) if record else None
            if not user or not user.get('totpEnabled'):
                handler.response_cookie = self.short_cookie('cad_2fa', '', 0)
                fail(400, 'TWO_FACTOR_EXPIRED', 'Phiên xác thực đã hết hạn. Vui lòng đăng nhập lại.')
            used = self.second_factor(user, body.get('code'))
            if not used:
                if record['attempts'] >= 5:
                    self.db.tokens.delete_one({'_id': record['_id']})
                fail(400, 'INVALID_2FA_CODE', 'Mã xác thực không đúng hoặc đã dùng.')
            self.db.tokens.delete_one({'_id': record['_id']})
            handler.response_cookie = [self.short_cookie('cad_2fa', '', 0), self.sign_in(user, record['days'], handler)]
            user = self.db.users.find_one({'id': user['id']})
            if used == 'recovery':
                self.notify(user, 'Đã dùng mã dự phòng', f'Một mã dự phòng vừa được dùng để đăng nhập. Còn lại {len(user.get("recoveryCodes", []))} mã.')
            handler.json_response(200, {'user': public_user(user), 'next': record.get('next') or '/files'})
            return
        if action == 'confirm-email':
            token = body.get('token')
            if not isinstance(token, str) or len(token) > 200:
                fail(400, 'INVALID_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn.')
            record = self.db.tokens.find_one_and_delete({'_id': digest(token), 'kind': 'email-change', 'expiresAt': {'$gt': utc()}})
            user = self.db.users.find_one({'id': record['userId']}) if record else None
            if not user:
                fail(400, 'INVALID_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn.')
            try:
                self.db.users.update_one({'id': user['id']}, {'$set': {'email': record['newEmail'], 'verified': True}})
            except DuplicateKeyError:
                fail(409, 'EMAIL_EXISTS', 'Email đã được đăng ký.')
            # Links already mailed to the previous address stop working.
            self.db.tokens.delete_many({'userId': user['id'], 'kind': {'$in': ['verify', 'reset', 'email-change']}})
            self.notify(user, 'Email đăng nhập đã thay đổi', f'Email đăng nhập của tài khoản đã đổi từ {user["email"]} sang {record["newEmail"]}.')
            handler.json_response(200, {'message': 'Đã đổi email.'})
            return
        if action in ('verify-email', 'reset-password'):
            token = body.get('token')
            if not isinstance(token, str) or len(token) > 200:
                fail(400, 'INVALID_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn.')
            hashed = password_hash(body.get('password')) if action == 'reset-password' else None
            record = self.db.tokens.find_one_and_delete({'_id': digest(token), 'kind': 'reset' if hashed else 'verify', 'expiresAt': {'$gt': utc()}})
            if not record:
                fail(400, 'INVALID_TOKEN', 'Liên kết không hợp lệ hoặc đã hết hạn.')
            self.db.users.update_one({'id': record['userId']}, {'$set': {'passwordHash': hashed} if hashed else {'verified': True}})
            if hashed:
                self.db.sessions.delete_many({'userId': record['userId']})
                self.db.tokens.delete_many({'userId': record['userId'], 'kind': 'reset'})
                owner = self.db.users.find_one({'id': record['userId']})
                if owner:
                    self.notify(owner, 'Mật khẩu đã được đặt lại', 'Mật khẩu tài khoản CAD Native của bạn vừa được đặt lại qua email.')
            handler.json_response(200, {'message': 'Đã cập nhật. Bạn có thể đăng nhập.'})
            return
        user = self.user(handler)
        if action == 'logout':
            self.db.sessions.delete_one({'_id': handler.account_session['_id']})
            handler.response_cookie = self.session_cookie('', 0)
        elif action == 'change-password':
            if not user.get('passwordHash'):
                fail(400, 'PASSWORD_NOT_SET', 'Tài khoản chưa có mật khẩu. Hãy đặt mật khẩu trước.')
            if not password_matches(body.get('currentPassword'), user['passwordHash']):
                fail(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng.')
            self.db.users.update_one({'id': user['id']}, {'$set': {'passwordHash': password_hash(body.get('password'))}})
            self.db.sessions.delete_many({'userId': user['id']})
            handler.response_cookie = self.session_cookie('', 0)
            self.notify(user, 'Mật khẩu đã thay đổi', 'Mật khẩu tài khoản CAD Native của bạn vừa được thay đổi. Mọi phiên đăng nhập cũ đã bị đăng xuất.')
        elif action == 'set-password':
            # First password for an account created with Google/GitHub/Facebook: both ways then sign in.
            if user.get('passwordHash'):
                fail(400, 'PASSWORD_ALREADY_SET', 'Tài khoản đã có mật khẩu. Hãy dùng đổi mật khẩu.')
            self.db.users.update_one({'id': user['id']}, {'$set': {'passwordHash': password_hash(body.get('password'))}})
            self.notify(user, 'Đã đặt mật khẩu', 'Bạn có thể đăng nhập bằng email hoặc tên đăng nhập và mật khẩu, ngoài tài khoản liên kết.')
            handler.json_response(200, public_user(self.db.users.find_one({'id': user['id']})))
            return
        elif action == 'profile':
            changes = {}
            if 'name' in body:
                name = body['name']
                if not isinstance(name, str) or not 1 <= len(name.strip()) <= 100:
                    fail(400, 'INVALID_NAME', 'Nhập họ tên tối đa 100 ký tự.')
                changes['name'] = name.strip()
            unset = {}
            if 'username' in body:
                username = body['username']
                if username in (None, ''):
                    unset['username'] = ''
                elif not isinstance(username, str) or not USERNAME.fullmatch(username.strip().lower()):
                    fail(400, 'INVALID_USERNAME', 'Tên đăng nhập gồm 3–32 ký tự a-z, 0-9, dấu chấm, gạch ngang hoặc gạch dưới.')
                else:
                    changes['username'] = username.strip().lower()
            update = {**({'$set': changes} if changes else {}), **({'$unset': unset} if unset else {})}
            if update:
                try:
                    self.db.users.update_one({'id': user['id']}, update)
                except DuplicateKeyError:
                    fail(409, 'USERNAME_EXISTS', 'Tên đăng nhập đã được dùng.')
                if changes.get('username') and changes['username'] != user.get('username'):
                    self.notify(user, 'Tên đăng nhập đã đặt', f'Bạn có thể đăng nhập bằng tên "{changes["username"]}" và mật khẩu.')
            handler.json_response(200, public_user(self.db.users.find_one({'id': user['id']})))
            return
        elif action == 'change-email':
            email = body.get('email', '')
            if not isinstance(email, str) or not re.fullmatch(r'[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}', email.strip()):
                fail(400, 'INVALID_EMAIL', 'Email không hợp lệ.')
            email = email.strip().lower()
            if user.get('passwordHash') and not password_matches(body.get('password'), user['passwordHash']):
                fail(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng.')
            if email == user['email']:
                fail(400, 'SAME_EMAIL', 'Đây đã là email hiện tại.')
            if self.db.users.find_one({'email': email}, {'_id': 1}):
                fail(409, 'EMAIL_EXISTS', 'Email đã được đăng ký.')
            if not os.environ.get('CAD_SMTP_HOST'):
                fail(503, 'EMAIL_UNAVAILABLE', 'Chưa cấu hình SMTP để gửi email.')
            self.limit('email-change:'+user['id'], 5)
            token = secrets.token_urlsafe(32)
            self.db.tokens.delete_many({'userId': user['id'], 'kind': 'email-change'})
            self.db.tokens.insert_one({'_id': digest(token), 'userId': user['id'], 'kind': 'email-change', 'newEmail': email,
                                       'expiresAt': utc()+timedelta(minutes=30)})
            try:
                self.send_mail(email, 'CAD Native - Xác nhận email mới',
                               f'Mở liên kết trong 30 phút để dùng địa chỉ này đăng nhập CAD Native:\n{self.origin}/confirm-email?token={quote(token)}\n')
            except ApiError:
                self.db.tokens.delete_one({'_id': digest(token)})
                raise
            self.notify(user, 'Yêu cầu đổi email', f'Có yêu cầu đổi email đăng nhập sang {email}. Email chỉ đổi sau khi xác nhận từ địa chỉ mới.')
            handler.json_response(200, {'pendingEmail': email})
            return
        elif action == 'revoke-session':
            target = body.get('id')
            session = self.db.sessions.find_one({'userId': user['id'], 'sid': target}) if isinstance(target, str) else None
            if not session:
                fail(404, 'NOT_FOUND', 'Phiên đăng nhập không tồn tại.')
            self.db.sessions.delete_one({'_id': session['_id']})
            if session['_id'] == handler.account_session['_id']:
                handler.response_cookie = self.session_cookie('', 0)
        elif action == 'revoke-other-sessions':
            removed = self.db.sessions.delete_many({'userId': user['id'], '_id': {'$ne': handler.account_session['_id']}}).deleted_count
            handler.json_response(200, {'revoked': removed})
            return
        elif action == '2fa-setup':
            if user.get('totpEnabled'):
                fail(400, 'TWO_FACTOR_ENABLED', 'Xác thực 2 lớp đã bật.')
            secret = base64.b32encode(secrets.token_bytes(20)).decode().rstrip('=')
            self.db.users.update_one({'id': user['id']}, {'$set': {'totpPending': secret}})
            uri = f"otpauth://totp/{quote('CAD Native:' + user['email'])}?secret={secret}&issuer={quote('CAD Native')}&digits=6&period=30"
            handler.json_response(200, {'secret': secret, 'uri': uri})
            return
        elif action == '2fa-enable':
            secret = user.get('totpPending')
            if not secret or user.get('totpEnabled'):
                fail(400, 'TWO_FACTOR_NOT_STARTED', 'Hãy bắt đầu thiết lập xác thực 2 lớp trước.')
            step = totp_step(secret, body.get('code'))
            if step is None:
                fail(400, 'INVALID_2FA_CODE', 'Mã xác thực không đúng hoặc đã dùng.')
            codes = recovery_codes()
            self.db.users.update_one({'id': user['id']}, {
                '$set': {'totpSecret': secret, 'totpEnabled': True, 'totpLastStep': step, 'recoveryCodes': [digest(c) for c in codes]},
                '$unset': {'totpPending': ''}})
            # Sessions opened before the second factor existed are signed out.
            self.db.sessions.delete_many({'userId': user['id'], '_id': {'$ne': handler.account_session['_id']}})
            self.notify(user, 'Đã bật xác thực 2 lớp', 'Từ nay đăng nhập cần thêm mã từ ứng dụng xác thực. Các phiên đăng nhập khác đã bị đăng xuất.')
            handler.json_response(200, {'user': public_user(self.db.users.find_one({'id': user['id']})),
                                        'recoveryCodes': [shown_code(c) for c in codes]})
            return
        elif action == '2fa-disable':
            if not user.get('totpEnabled'):
                fail(400, 'TWO_FACTOR_DISABLED', 'Xác thực 2 lớp chưa bật.')
            if not self.second_factor(user, body.get('code')):
                fail(400, 'INVALID_2FA_CODE', 'Mã xác thực không đúng hoặc đã dùng.')
            self.db.users.update_one({'id': user['id']}, {'$unset': {'totpSecret': '', 'totpEnabled': '', 'totpLastStep': '', 'recoveryCodes': ''}})
            self.notify(user, 'Đã tắt xác thực 2 lớp', 'Đăng nhập không còn cần mã từ ứng dụng xác thực.')
            handler.json_response(200, public_user(self.db.users.find_one({'id': user['id']})))
            return
        elif action == '2fa-recovery-codes':
            if not user.get('totpEnabled'):
                fail(400, 'TWO_FACTOR_DISABLED', 'Xác thực 2 lớp chưa bật.')
            if not self.second_factor(user, body.get('code')):
                fail(400, 'INVALID_2FA_CODE', 'Mã xác thực không đúng hoặc đã dùng.')
            codes = recovery_codes()
            self.db.users.update_one({'id': user['id']}, {'$set': {'recoveryCodes': [digest(c) for c in codes]}})
            self.notify(user, 'Đã tạo mã dự phòng mới', 'Các mã dự phòng cũ không còn dùng được.')
            handler.json_response(200, {'user': public_user(self.db.users.find_one({'id': user['id']})),
                                        'recoveryCodes': [shown_code(c) for c in codes]})
            return
        elif action == 'delete-account':
            if user.get('passwordHash'):
                if not password_matches(body.get('password'), user['passwordHash']):
                    fail(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng.')
            elif not isinstance(body.get('confirm'), str) or body['confirm'].strip().lower() != user['email']:
                fail(400, 'CONFIRM_MISMATCH', 'Nhập đúng email của tài khoản để xác nhận.')
            if user.get('totpEnabled') and not self.second_factor(user, body.get('code')):
                fail(400, 'INVALID_2FA_CODE', 'Mã xác thực không đúng hoặc đã dùng.')
            self.delete_account(user)
            handler.response_cookie = self.session_cookie('', 0)
            if os.environ.get('CAD_SMTP_HOST'):
                try:
                    self.send_mail(user['email'], 'CAD Native - Tài khoản đã bị xoá',
                                   'Tài khoản CAD Native và toàn bộ bản vẽ của bạn đã bị xoá theo yêu cầu. Thao tác này không thể hoàn tác.\n')
                except ApiError:
                    logging.warning('Account deletion email not delivered')
        elif action == 'unlink':
            provider = body.get('provider')
            identities = [i for i in user.get('identities', []) if i['provider'] != provider]
            if len(identities) == len(user.get('identities', [])):
                fail(404, 'NOT_FOUND', 'Tài khoản liên kết không tồn tại.')
            if not identities and not user.get('passwordHash'):
                fail(400, 'LAST_SIGN_IN_METHOD', 'Hãy đặt mật khẩu hoặc liên kết tài khoản khác trước khi gỡ cách đăng nhập cuối cùng.')
            self.db.users.update_one({'id': user['id']}, {'$pull': {'identities': {'provider': provider}}})
            from .oauth import PROVIDERS
            label = PROVIDERS.get(provider, {}).get('label', provider)
            self.notify(user, f'Đã gỡ liên kết {label}', f'Tài khoản {label} không còn dùng để đăng nhập CAD Native.')
            handler.json_response(200, public_user(self.db.users.find_one({'id': user['id']})))
            return
        elif action == 'resend-verification':
            if not user['verified']:
                self.limit('verify:'+user['id'], 3)
                self.mail_token(user, 'verify')
        else:
            fail(404, 'NOT_FOUND', 'Unknown auth route.')
        handler.json_response(200, {'message': 'Đã thực hiện.'})

    def oauth_redirect_uri(self, provider, site):
        # The callback must reach the same host that set the state cookie: by default the
        # web app origin the user started from (one of CAD_ALLOWED_ORIGINS), via its API proxy.
        base = os.environ.get('CAD_OAUTH_REDIRECT_BASE', site + '/cad-api').rstrip('/')
        return f'{base}/auth/oauth/{provider}/callback'

    def oauth_state_cookie(self, value, seconds):
        name = '__Host-cad_oauth' if self.secure_cookie else 'cad_oauth'
        secure = '; Secure' if self.secure_cookie else ''
        return f'{name}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={seconds}{secure}'

    def oauth(self, handler, url):
        """GET /auth/oauth/<provider>/start?mode=login|link&next=/path and .../callback.

        The state is single use, expires in 10 minutes and is bound to this browser by a cookie,
        so a callback URL from someone else's sign-in cannot log this browser in (login CSRF).
        """
        from .oauth import OAuthError, PROVIDERS, authorize_url, config, profile
        from urllib.parse import parse_qs
        if handler.command != 'GET':
            fail(405, 'METHOD_NOT_ALLOWED', 'GET required.')
        parts = url.path.strip('/').split('/')
        if len(parts) != 4 or parts[3] not in ('start', 'callback') or parts[2] not in PROVIDERS:
            fail(404, 'NOT_FOUND', 'Unknown sign-in route.')
        provider, step, query = parts[2], parts[3], parse_qs(url.query)
        def arg(name):
            value = query.get(name, [''])[0]
            return value if len(value) <= 2048 else ''
        def finish(location, cookies=(), site=None):
            handler.response_cookie = [self.oauth_state_cookie('', 0), *cookies]
            handler.redirect_response((site or self.origin) + location)
        if step == 'start':
            self.limit('oauth-ip:'+handler.client_address[0], 30)
            mode = 'link' if arg('mode') == 'link' else 'login'
            target = arg('next')
            target = target if target.startswith('/') and not target.startswith('//') and '\\' not in target else ('/account' if mode == 'link' else '/files')
            site = arg('origin') if arg('origin') in self.allowed_origins else self.origin
            if not config(provider):
                return finish(('/account' if mode == 'link' else '/login') + '?oauthError=OAUTH_DISABLED', site=site)
            owner = self.user(handler)['id'] if mode == 'link' else None
            state, redirect_uri = secrets.token_urlsafe(32), self.oauth_redirect_uri(provider, site)
            self.db.tokens.insert_one({'_id': digest(state), 'kind': 'oauth-state', 'provider': provider, 'mode': mode,
                                       'userId': owner, 'next': target, 'site': site, 'redirectUri': redirect_uri,
                                       'expiresAt': utc()+timedelta(minutes=10)})
            handler.response_cookie = [self.oauth_state_cookie(state, 600)]
            handler.redirect_response(authorize_url(provider, state, redirect_uri))
            return
        state = arg('state')
        cookie = SimpleCookie()
        try:
            cookie.load(handler.headers.get('Cookie', ''))
        except Exception:
            pass
        held = cookie.get('__Host-cad_oauth' if self.secure_cookie else 'cad_oauth')
        record = None
        if state and held and hmac.compare_digest(held.value, state):
            record = self.db.tokens.find_one_and_delete({'_id': digest(state), 'kind': 'oauth-state', 'provider': provider,
                                                         'expiresAt': {'$gt': utc()}})
        back = '/account' if record and record.get('mode') == 'link' else '/login'
        site = record.get('site') if record else None
        try:
            if not record:
                raise OAuthError('OAUTH_STATE_INVALID')
            if arg('error'):
                raise OAuthError('OAUTH_CANCELLED')
            if not arg('code'):
                raise OAuthError('OAUTH_PROVIDER_ERROR')
            person = profile(provider, arg('code'), record['redirectUri'])
            identity = {'provider': provider, 'subject': person['subject'], 'email': person['email'], 'linkedAt': stamp()}
            label = PROVIDERS[provider]['label']
            owner = self.db.users.find_one({'identities': {'$elemMatch': {'provider': provider, 'subject': person['subject']}}})
            if record['mode'] == 'link':
                user = self.db.users.find_one({'id': record['userId']})
                if not user:
                    raise OAuthError('OAUTH_STATE_INVALID')
                if owner and owner['id'] != user['id']:
                    raise OAuthError('OAUTH_LINKED_ELSEWHERE')
                if not owner:
                    self.db.users.update_one({'id': user['id']}, {'$pull': {'identities': {'provider': provider}}})
                    self.db.users.update_one({'id': user['id']}, {'$push': {'identities': identity}})
                    self.notify(user, f'Đã liên kết {label}', f'Bạn có thể đăng nhập CAD Native bằng tài khoản {label} ({person["email"] or person["subject"]}).')
                return finish(f'{record["next"]}?oauthLinked={provider}', site=site)
            user = owner
            if user is None and person['email']:
                existing = self.db.users.find_one({'email': person['email']})
                if existing:
                    if not person['emailVerified'] or any(i['provider'] == provider for i in existing.get('identities', [])):
                        # Only a provider-verified address may join an existing account; otherwise
                        # the owner signs in with the password and links from account settings.
                        raise OAuthError('OAUTH_EMAIL_IN_USE')
                    changes = {'$push': {'identities': identity}, '$set': {'verified': True}}
                    if not existing.get('verified'):
                        # The address was never confirmed: whoever chose that password cannot keep access.
                        changes['$unset'] = {'passwordHash': ''}
                        self.db.sessions.delete_many({'userId': existing['id']})
                        self.db.tokens.delete_many({'userId': existing['id']})
                    self.db.users.update_one({'id': existing['id']}, changes)
                    user = self.db.users.find_one({'id': existing['id']})
                    self.notify(user, f'Đã liên kết {label}', f'Tài khoản {label} có cùng email đã được liên kết để đăng nhập.')
            if user is not None and user.get('totpEnabled'):
                return finish('/login?twoFactor=1', [self.start_two_factor(user, 30, record['next'])], site=site)
            if user is None:
                if not person['email']:
                    raise OAuthError('OAUTH_EMAIL_REQUIRED')
                user = {'id': uuid.uuid4().hex, 'name': person['name'], 'email': person['email'],
                        'verified': person['emailVerified'], 'identities': [identity], 'createdAt': stamp()}
                try:
                    self.db.users.insert_one(user)
                except DuplicateKeyError:
                    raise OAuthError('OAUTH_EMAIL_IN_USE')
            return finish(record['next'], [self.sign_in(user, 30, handler)], site=site)
        except OAuthError as error:
            return finish(f'{back}?oauthError={error.code}', site=site)

    def drawing(self, owner, identifier):
        record = self.db.drawings.find_one({'id': identifier, 'ownerId': owner, 'status': {'$ne': 'deleted'}})
        if not record:
            fail(404, 'NOT_FOUND', 'Không tìm thấy bản vẽ.')
        return clean(record)

    def new_drawing(self, owner, filename, size, source_format, kind='drawing', file_id=None):
        from .conversion import FORMATS
        if not isinstance(filename, str) or not 1 <= len(filename) <= 255 or any(ord(c) < 32 for c in filename):
            fail(400, 'INVALID_FILENAME', 'Tên file không hợp lệ.')
        inferred={'dwg':'DWG','dxf':'DXF','svg':'SVG','pdf':'PDF','dwf':'DWF','dwfx':'DWFx','cadview':'THREEJSVIEW','json':'THREEJSVIEW'}.get(filename.rsplit('.',1)[-1].lower())
        source_format=source_format if source_format is not None else inferred
        if source_format not in FORMATS:fail(400,'INVALID_FORMAT','Định dạng không hỗ trợ.')
        if inferred and inferred!=source_format:fail(422,'SOURCE_FORMAT_MISMATCH','Filename extension and formatForm do not match.')
        if type(size) is not int or not 0 < size <= self.max_upload:
            fail(413, 'INPUT_LIMIT_EXCEEDED', 'File phải nhỏ hơn hoặc bằng 128 MiB.')
        identifier = uuid.uuid4().hex
        prefix = f'drawings/{owner}/{identifier}'
        ext = {'THREEJSVIEW':'cadview'}.get(source_format,source_format.lower())
        record = {'id': identifier, 'sourceVersionId': identifier, 'ownerId': owner, 'filename': filename,
                  'bytes': size, 'formatForm': source_format, 'kind': kind, 'status': 'uploading',
                  'createdAt': stamp(), 'prefix': prefix, 'sourceKey': f'{prefix}/source/original.{ext}',
                  'stagingKey': f'staging/{owner}/{identifier}', 'immutable': True}
        if kind=='drawing':self.attach_version(record,file_id)
        else:self.db.drawings.insert_one(dict(record))
        return record

    def document(self, record):
        return {k: record[k] for k in ('sourceVersionId', 'formatForm', 'bytes', 'sha256', 'createdAt', 'immutable')}

    def finalize(self, owner, identifier):
        record = self.drawing(owner, identifier)
        if 'sha256' in record:
            return self.document(record)
        claim = uuid.uuid4().hex
        locked = self.db.drawings.find_one_and_update(
            {'id': identifier, 'ownerId': owner, '$or': [{'status': 'uploading'}, {'status': 'verifying', 'verifyUntil': {'$lt': utc()}}]},
            {'$set': {'status': 'verifying', 'verifyClaim': claim, 'verifyUntil': utc()+timedelta(minutes=10)}})
        if not locked:
            fail(409, 'UPLOAD_BUSY', 'File đang được xác nhận. Vui lòng thử lại.')
        try:
            stat = self.objects.stat_object(self.bucket, record['stagingKey'])
            if stat.size != record['bytes']:
                fail(422, 'SIZE_MISMATCH', 'Dung lượng upload không khớp.')
            with tempfile.TemporaryDirectory(prefix='cad-upload-') as temp:
                path = Path(temp)/'source'
                response = self.objects.get_object(self.bucket, record['stagingKey'])
                hasher = hashlib.sha256()
                remaining = record['bytes']
                try:
                    with path.open('wb') as stream:
                        while remaining:
                            chunk = response.read(min(1024*1024, remaining))
                            if not chunk:
                                fail(422, 'TRUNCATED_UPLOAD', 'File upload chưa hoàn chỉnh.')
                            stream.write(chunk)
                            hasher.update(chunk)
                            remaining -= len(chunk)
                        if response.read(1):
                            fail(422, 'SIZE_MISMATCH', 'Dung lượng upload không khớp.')
                finally:
                    response.close()
                    response.release_conn()
                if sniff(path) != record['formatForm']:
                    fail(422, 'SOURCE_FORMAT_MISMATCH', 'Nội dung file không khớp định dạng.')
                # Upload the exact bytes validated, never a mutable staging copy.
                source_key = f"{record['prefix']}/source/{claim}/original" + Path(record['sourceKey']).suffix
                self.objects.fput_object(self.bucket, source_key, str(path))
            result = self.db.drawings.update_one({'id': identifier, 'verifyClaim': claim, 'status': 'verifying'},
                {'$set': {'status': 'uploaded', 'sha256': hasher.hexdigest(), 'sourceKey': source_key},
                 '$unset': {'verifyClaim': '', 'verifyUntil': ''}})
            if not result.modified_count:
                fail(409, 'UPLOAD_BUSY', 'Upload ownership changed. Retry.')
            self.objects.remove_object(self.bucket, record['stagingKey'])
            return self.document(self.drawing(owner, identifier))
        except Exception:
            self.db.drawings.update_one({'id': identifier, 'verifyClaim': claim}, {'$set': {'status': 'uploading'}, '$unset': {'verifyClaim': '', 'verifyUntil': ''}})
            raise

    def submit(self, owner, request, force=False):
        preflight(request)
        source = self.drawing(owner, request['sourceVersionId'])
        if 'sha256' not in source or source['formatForm'] != request['formatForm']:
            fail(409, 'SOURCE_NOT_READY', 'Nguồn chưa upload xong hoặc sai định dạng.')
        signature=request_signature(request)
        existing=self.db.jobs.find_one({'ownerId':owner,'sourceVersionId':source['id'],'formatTo':request['formatTo'],
            '$or':[{'requestHash':signature},{'request':request}]},sort=[('createdAt',-1)])
        # Legacy viewer jobs have no compact request field; keep their object keys too.
        if not existing and request['formatTo']=='THREEJSVIEW':
            existing=self.db.jobs.find_one({'id':source.get('currentJobId'),'ownerId':owner,'formatTo':'THREEJSVIEW'})
        same_request=not existing or (existing.get('requestHash') or request_signature(existing.get('request') or self.read_json(existing['requestKey'])))==signature
        if existing and existing['status'] in ('queued','running'):
            if not same_request:fail(409,'CONVERSION_BUSY','A conversion with other settings is running. Retry when it finishes.')
            if existing['status']=='queued' and existing.get('resumePending'):
                resumed=self.db.jobs.find_one_and_update({'id':existing['id'],'ownerId':owner,'status':'queued','generation':existing.get('generation',0),'notBefore':{'$gt':utc()}},
                    {'$set':{'notBefore':utc()},'$inc':{'revision':1}},return_document=ReturnDocument.AFTER)
                if resumed:
                    existing=resumed
                    self.notify_job(existing['id'])
            return self.public_job(existing)
        if existing and existing['status']=='succeeded' and not force and not existing.get('stale') and same_request:
            return self.public_job(existing)
        if existing and not same_request:force=True
        if self.db.jobs.count_documents({'ownerId': owner, 'status': {'$in': ['queued', 'running']}}) >= self.max_jobs:
            fail(429, 'QUEUE_FULL', 'Hàng đợi đang đầy. Vui lòng thử lại sau.')
        identifier = existing['id'] if existing else uuid.uuid4().hex
        prefix = f"{source['prefix']}/derived/{request['formatTo'].lower()}"
        if request['formatTo']!='THREEJSVIEW' or source['kind']!='drawing':prefix+='/'+signature[:20]
        key = existing['requestKey'] if existing else prefix+'/request.json'
        self.put_json(key, request)
        record = {'id': identifier, 'ownerId': owner, 'sourceVersionId': source['id'], 'kind': 'conversion',
                  'formatForm': request['formatForm'], 'formatTo': request['formatTo'], 'status': 'queued','generation':1,'revision':1,
                  'sourceSha256': source['sha256'], 'sourceKey': source['sourceKey'], 'requestKey': key,
                  'createdAt': stamp(), 'queuedAt':stamp(), 'converterBuild': 'cad-native-display-0.6', 'attempts': 0, 'complete': False, 'autocadComparisonVerified': False,
                  'request':request,'requestHash':signature,'artifactPrefix':prefix}
        # Source-level fencing makes one canonical viewer conversion idempotent.
        if request['formatTo'] == 'THREEJSVIEW' and source['kind'] == 'drawing':
            selected = self.db.drawings.find_one_and_update(
                {'id': source['id'], 'ownerId': owner, 'status': {'$in': ['uploaded', 'failed', *(['ready'] if force else [])]}},
                {'$set': {'status': 'queued', 'currentJobId': identifier}})
            if not selected:
                current = self.drawing(owner, source['id'])
                existing = self.db.jobs.find_one({'id': current.get('currentJobId'), 'ownerId': owner})
                if existing:
                    return self.public_job(existing)
                # Recover the window between source update and durable job insertion.
                fail(409, 'JOB_PENDING', 'Job đang được tạo. Vui lòng thử lại.')
        try:
            if existing:
                updated=self.db.jobs.find_one_and_update({'id':identifier,'ownerId':owner,'status':{'$in':['succeeded','failed']}},
                    {'$set':{'status':'queued','attempts':0,'queuedAt':stamp(),'request':request,'requestHash':signature,'rebuildAt':stamp(),'converterBuild':'cad-native-display-0.6'},
                     '$inc':{'generation':1,'revision':1},'$unset':{'error':'','finishedAt':'','startedAt':'','leaseUntil':'','stale':'','checkpoint':'','progress':'','progressRevision':'','resumeCount':'','notBefore':'','resumePending':''}},return_document=ReturnDocument.AFTER)
                if not updated:return self.public_job(self.db.jobs.find_one({'id':identifier,'ownerId':owner}))
                record=updated
            else:self.db.jobs.insert_one(record)
        except DuplicateKeyError:
            winner=self.db.jobs.find_one({'ownerId':owner,'sourceVersionId':source['id'],'formatTo':request['formatTo'],'requestHash':signature})
            if winner:return self.public_job(winner)
            raise
        except Exception:
            self.db.drawings.update_one({'id': source['id'], 'currentJobId': identifier}, {'$set': {'status': 'failed'}})
            raise
        self.notify_job(record['id'])
        return self.public_job(record)

    def notify_job(self,identifier):
        record=self.db.jobs.find_one({'id':identifier})
        if record:
            if record['status']=='queued':self.wake.set()
            self.events.publish(record['ownerId'],{'type':'job.updated','jobId':record['id'],
                'sourceVersionId':record['sourceVersionId'],'status':record['status'],
                'generation':record.get('generation',0),'revision':record.get('revision',0),
                **({k:record[k] for k in ('progress','progressRevision','resumeCount') if k in record})})

    def fail_queued(self,owner,source_ids):
        # Deletion is also a terminal job transition. Wake event-driven waiters
        # after the durable write, including jobs never claimed by the worker.
        for job in self.db.jobs.find({'ownerId':owner,'sourceVersionId':{'$in':source_ids},'status':'queued'},{'id':1}):
            changed=self.db.jobs.update_one({'id':job['id'],'ownerId':owner,'status':'queued'},
                {'$set':{'status':'failed','finishedAt':stamp(),'error':{'code':'DELETED','message':'Source version deleted.'}},'$inc':{'revision':1}})
            if changed.modified_count:self.notify_job(job['id'])

    def public_job(self, record):
        from .server import ARTIFACTS
        result = {k: record[k] for k in ('id', 'kind', 'status', 'createdAt', 'sourceVersionId', 'sourceSha256', 'formatForm', 'formatTo', 'complete', 'autocadComparisonVerified')}
        for key in ('startedAt', 'finishedAt', 'error', 'converterBuild', 'rebuildAt','generation','revision','progress','progressRevision','resumeCount','resumePending'):
            if key in record:
                result[key] = record[key]
        result['artifacts'] = [{'name': name, 'contentType': ARTIFACTS.get(name, 'application/octet-stream' if name.endswith('.cadview') else 'application/json'),
                                 'url': f"/v1/jobs/{record['id']}/artifacts/{name}"} for name in record.get('artifactKeys', {})]
        return result

    def work(self):
        from .cloud_checkpoints import WorkerInterrupted,sweep
        while not self.stopping.is_set():
            try:
                self.wake.clear()
                self.reconcile()
                sweep(self)
                attempt = uuid.uuid4().hex
                record = self.db.jobs.find_one_and_update(
                    {'attempts': {'$lt': 3}, '$or': [{'status': 'queued'}, {'status': 'running', 'leaseUntil': {'$lt': utc()}}],
                     '$and':[{'$or':[{'notBefore':{'$exists':False}},{'notBefore':{'$lte':utc()}}]}]},
                    {'$set': {'status': 'running', 'attempt': attempt, 'leaseUntil': utc()+timedelta(seconds=60), 'startedAt': stamp()}, '$inc': {'attempts': 1,'revision':1}},
                    sort=[('queuedAt',1),('createdAt', 1)], return_document=ReturnDocument.AFTER)
                if record:
                    if 'generation' not in record:
                        self.db.jobs.update_one({'id':record['id'],'attempt':record['attempt'],'generation':{'$exists':False}}, {'$set':{'generation':0}})
                        record['generation']=0
                    self.notify_job(record['id'])
                    lease_stop = threading.Event()
                    def renew_lease():
                        while not lease_stop.wait(10):
                            try:
                                self.db.jobs.update_one({'id': record['id'], 'attempt': record['attempt'], 'status': 'running'},
                                    {'$set': {'leaseUntil': utc()+timedelta(seconds=60)}})
                            except Exception:
                                logging.warning('Could not renew worker lease')
                    lease_thread = threading.Thread(target=renew_lease, daemon=True)
                    lease_thread.start()
                    try:
                        self.run(record)
                    except (WorkerInterrupted,OSError,S3Error):
                        current=self.db.jobs.find_one({'id':record['id'],'attempt':record['attempt'],'status':'running'})
                        if current and current.get('checkpoint') and current.get('attempts',0)<3:
                            self.db.jobs.update_one({'id':record['id'],'attempt':record['attempt'],'status':'running'},
                                {'$set':{'status':'queued','resumePending':True,'notBefore':utc()+timedelta(seconds=0 if self.stopping.is_set() else 300)},
                                 '$unset':{'leaseUntil':''},'$inc':{'revision':1}})
                            self.notify_job(record['id'])
                        else:self.finish(record,'failed',error={'code':'WORKER_INTERRUPTED','message':'Worker interrupted; rebuild to retry.'})
                    except Exception:
                        logging.exception('Cloud worker failed: %s', record['id'])
                        self.finish(record, 'failed', error={'code': 'CONVERSION_FAILED', 'message': 'Không xử lý được bản vẽ. Xem log của job.'})
                    finally:
                        lease_stop.set()
                        lease_thread.join(timeout=2)
                else:
                    self.wake.wait(1)
            except Exception:
                logging.exception('Cloud queue unavailable')
                self.stopping.wait(3)

    def finish(self, record, status, **values):
        result = self.db.jobs.update_one({'id': record['id'], 'attempt': record['attempt'], 'status': 'running'},
            {'$set': {'status': status, 'finishedAt': stamp(), **values}, '$inc':{'revision':1},'$unset': {'leaseUntil': ''}})
        if result.modified_count:
            self.db.drawings.update_one({'id': record['sourceVersionId'], 'currentJobId': record['id'], 'status': {'$ne': 'deleted'}},
                {'$set': {'status': 'ready' if status == 'succeeded' else 'failed', 'updatedAt': stamp()}})
            self.notify_job(record['id'])

    def reconcile(self):
        # Repair cross-collection publication if a process died between writes.
        for source in self.db.drawings.find({'status': {'$in': ['queued', 'converting']}}).limit(100):
            job = self.db.jobs.find_one({'id': source.get('currentJobId')})
            if job and job['status'] in ('succeeded', 'failed'):
                self.db.drawings.update_one({'id': source['id'], 'currentJobId': job['id'], 'status': source['status']},
                    {'$set': {'status': 'ready' if job['status'] == 'succeeded' else 'failed'}})
            elif not job and source['createdAt'] < (utc()-timedelta(minutes=10)).isoformat():
                self.db.drawings.update_one({'id': source['id'], 'status': source['status']}, {'$set': {'status': 'failed'}})
        for job in self.db.jobs.find({'status': 'running', 'attempts': {'$gte': 3}, 'leaseUntil': {'$lt': utc()}}).limit(100):
            self.finish(job, 'failed', error={'code': 'WORKER_INTERRUPTED', 'message': 'Job bị gián đoạn nhiều lần. Có thể thử lại.'})
        # Deleted files remain tombstoned until every private object is removed.
        for source in self.db.drawings.find({'status': 'deleted', 'purged': {'$ne': True}}).limit(10):
            active = self.db.jobs.count_documents({'sourceVersionId': source['id'], 'status': 'running'})
            if active:
                continue
            for item in self.objects.list_objects(self.bucket, prefix=source['prefix']+'/', recursive=True):
                self.objects.remove_object(self.bucket, item.object_name)
            self.objects.remove_object(self.bucket, source['stagingKey'])
            if source.get('accountDeleted'):
                self.db.drawings.delete_one({'id': source['id']})
            else:
                self.db.drawings.update_one({'id': source['id']}, {'$set': {'purged': True}})

    def run(self, record):
        from .server import ARTIFACTS
        source = self.drawing(record['ownerId'], record['sourceVersionId'])
        request = record.get('request') or self.read_json(record['requestKey'])
        self.put_json(record['requestKey'],request)
        self.db.drawings.update_one({'id': source['id'], 'currentJobId': record['id'], 'status': 'queued'}, {'$set': {'status': 'converting'}})
        prefix = record.get('artifactPrefix',f"{source['prefix']}/derived/{record['formatTo'].lower()}")
        record={**record,'artifactPrefix':prefix}
        def owned():
            if not self.db.jobs.find_one({'id':record['id'],'attempt':record['attempt'],'status':'running'}):
                raise RuntimeError('Worker lease lost before publication')
            self.drawing(record['ownerId'],record['sourceVersionId'])
        from .cloud_checkpoints import maintain_lease
        with maintain_lease(self,record), tempfile.TemporaryDirectory(prefix='cad-convert-') as temp:
            directory = Path(temp)
            from .cloud_checkpoints import CloudCheckpoint,WorkerInterrupted,sweep
            from .checkpoint import atomic_json
            checkpoint=CloudCheckpoint(self,record,directory/'checkpoint')
            checkpoint.progress({'phase':'downloading','completed':0,'total':source['bytes']},True)
            self.objects.fget_object(self.bucket, source['sourceKey'], str(directory/'source'))
            checkpoint.restore()
            (directory/'request.json').write_text(json.dumps(request), encoding='utf-8')
            atomic_json(directory/'binding.json',checkpoint.binding)
            output=checkpoint.root/'output'
            command = [sys.executable, '-m', 'cad_native', 'convert', '--input', str(directory/'source'),
                       '--request', str(directory/'request.json'), '--out', str(output),
                       '--expected-sha256', source['sha256'],'--progress-file',str(directory/'progress.json')]
            if source['formatForm']=='THREEJSVIEW':
                with (directory/'source').open('rb') as snapshot_stream:prefix_bytes=snapshot_stream.read(1)
                if prefix_bytes==b'{':
                    from .view import strict_json
                    doc=strict_json((directory/'source').read_bytes())
                    if doc.get('schemaVersion')=='cad-large-edit-snapshot-v1':
                        from .large_edits import authorized_base
                        base=authorized_base(self,record['ownerId'],doc)
                        base_path=directory/'base-original.dwg'
                        self.objects.fget_object(self.bucket,base['sourceKey'],str(base_path))
                        if hashlib.sha256(base_path.read_bytes()).hexdigest()!=base['sha256']:raise ValueError('LARGE_EDIT_BASE_HASH_MISMATCH')
                        command.extend(['--base-drawing',str(base_path)])
            from .checkpoint import large_input_threshold
            if source['bytes']>large_input_threshold():
                command.extend(['--checkpoint-dir',str(checkpoint.root),'--checkpoint-binding',str(directory/'binding.json')])
            with (directory/'worker.log').open('wb') as log:
                child = subprocess.Popen(command, cwd=Path(__file__).resolve().parents[1], stdout=log, stderr=subprocess.STDOUT,
                                         creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
                deadline, heartbeat = time.monotonic()+self.timeout, 0
                from .checkpoint import max_cli_seconds
                hard_deadline=time.monotonic()+max_cli_seconds()
                last_activity=None
                try:
                    while child.poll() is None:
                        if checkpoint.persist():deadline=time.monotonic()+self.timeout
                        progress_file=directory/'progress.json'
                        if progress_file.is_file():
                            progress=json.loads(progress_file.read_text(encoding='utf8'))
                            activity=(progress.get('phase'),progress.get('stage'),progress.get('completed'),progress.get('total'))
                            if activity!=last_activity:
                                last_activity=activity;deadline=time.monotonic()+self.timeout
                                checkpoint.progress(progress)
                        sweep(self)
                        # Return as soon as the CLI exits; still re-check stop/progress every 250 ms.
                        try:child.wait(.25)
                        except subprocess.TimeoutExpired:pass
                        if self.stopping.is_set() or time.monotonic() > min(deadline,hard_deadline):
                            raise WorkerInterrupted('Worker stopped or exceeded progress budget')
                        if time.monotonic() >= heartbeat:
                            renewed = self.db.jobs.update_one({'id': record['id'], 'attempt': record['attempt'], 'status': 'running'}, {'$set': {'leaseUntil': utc()+timedelta(seconds=60)}})
                            if not renewed.matched_count:
                                raise RuntimeError('Worker lease lost')
                            heartbeat = time.monotonic()+10
                finally:
                    if child.poll() is None:
                        child.kill()
                        child.wait()
            checkpoint.persist()
            owned()
            log_key=record.get('logKey',prefix+'/worker.log')
            self.objects.fput_object(self.bucket, log_key, str(directory/'worker.log'))
            if child.returncode:
                diagnostic=output/'failure.json'
                error=json.loads(diagnostic.read_text(encoding='utf-8')) if diagnostic.is_file() and diagnostic.stat().st_size<65536 else {
                    'code':'CONVERSION_FAILED','message':'File chưa được hỗ trợ hoặc convert thất bại.'}
                self.finish(record, 'failed', logKey=log_key, error=error)
                return
            required = {'report.json', 'metrics.json', {'DWG':'output.dwg','THREEJSVIEW': 'view.cadview', 'DXF': 'output.dxf', 'SVG': 'output.svg','PDF':'output.pdf'}[record['formatTo']]}
            if not all((output/name).is_file() for name in required):
                raise RuntimeError('Missing required conversion artifacts')
            report=json.loads((output/'report.json').read_text(encoding='utf-8'))
            keys = {}
            formats=dict(ARTIFACTS)
            tiles=list(output.glob('tile-*.cadview'))
            if len(tiles)>2048:raise RuntimeError('Tile count limit')
            for tile in tiles:
                import re
                if not re.fullmatch(r'tile-[0-9]{4}\.cadview',tile.name) or tile.stat().st_size>128*1024*1024:raise RuntimeError('Invalid tile artifact')
                formats[tile.name]='application/octet-stream'
            available=[(name,mime) for name,mime in formats.items() if (output/name).is_file()]
            for index,(name,mime) in enumerate(available,1):
                owned()
                keys[name] = record.get('artifactKeys',{}).get(name,prefix+'/'+name)
                checkpoint.publish(output/name, keys[name], mime)
                checkpoint.progress({'phase':'publishing','stage':'upload','completed':index,'total':len(available)})
            owned()
            metadata_key = record.get('metadataKey',prefix+'/metadata.json')
            self.put_json(metadata_key, {'source': self.document(source), 'request': request, 'artifactKeys': keys,
                                        'converter': 'cad-native', 'converterBuild':record.get('converterBuild'),
                                        'complete': report.get('complete',False),
                                        'autocadComparisonVerified': report.get('autocadComparisonVerified',False)})
            checkpoint.progress({'phase':'publishing','stage':'upload','completed':len(available),'total':len(available)},True)
            self.finish(record, 'succeeded', artifactKeys=keys, metadataKey=metadata_key, logKey=log_key,
                        complete=report.get('complete',False),
                        autocadComparisonVerified=report.get('autocadComparisonVerified',False))

    def dispatch(self, handler, url):
        """All account-mode routes terminate here; never fall back to disk APIs."""
        method, path = handler.command, url.path
        if method in ('POST', 'DELETE'):
            if handler.headers.get('X-CAD-Request') != '1':
                fail(403, 'CSRF_REJECTED', 'Missing request protection header.')
            origin = handler.headers.get('Origin')
            if origin and origin not in self.allowed_origins:
                fail(403, 'CSRF_REJECTED', 'Origin is not allowed.')
        if path.startswith('/auth/oauth/'):
            self.oauth(handler, url)
            return
        if path.startswith('/auth/'):
            self.auth(handler, path.split('/')[-1])
            return
        if method == 'GET' and path == '/v1/capabilities':
            from .versions import capabilities
            from .cloud_checkpoints import recovery_capabilities
            handler.json_response(200, {**capabilities(), 'storage': 'minio', 'jobRecovery': recovery_capabilities(), 'jobEvents': {'protocol':'job-events-v1','transport':'websocket','path':'/v1/events','authentication':'session-cookie','scope':'authenticated-user','recovery':'http-snapshot','durable':False,'multiInstance':False}, 'limits': {'maxUploadBytes': self.max_upload, 'jobTimeoutSeconds': self.timeout, 'workers': 1}})
            return
        user = self.user(handler)
        owner = user['id']
        if method=='GET' and path=='/v1/events':
            from .job_events import serve
            serve(handler,self,owner)
            return
        if self.file_routes(handler,url,user):return
        parts = path.strip('/').split('/')
        if method == 'GET' and path == '/v1/drawings':
            query = parse_qs(url.query)
            search = query.get('q', [''])[0][:200]
            status = query.get('status', [''])[0]
            try:
                page = max(1, min(100000, int(query.get('page', ['1'])[0])))
                size = int(query.get('pageSize', ['10'])[0])
            except ValueError:
                fail(400, 'INVALID_PAGE', 'Invalid page.')
            if size not in (10, 20, 50, 100):
                fail(400, 'INVALID_PAGE_SIZE', 'Page size must be 10, 20, 50 or 100.')
            match = {'ownerId': owner, 'kind': 'drawing', 'status': {'$ne': 'deleted'}}
            if status:
                match['status'] = status if status != 'deleted' else {'$ne': 'deleted'}
            if search:
                match['filename'] = {'$regex': re.escape(search), '$options': 'i'}
            values = [clean(v) for v in self.db.drawings.find(match).sort([('createdAt', -1), ('id', -1)]).skip((page-1)*size).limit(size)]
            handler.json_response(200, {'items': values, 'total': self.db.drawings.count_documents(match), 'page': page, 'pageSize': size})
            return
        if method == 'POST' and path == '/v1/drawings/uploads':
            self.limit('upload:'+owner, 100, 3600)
            body = self.body(handler)
            record = self.new_drawing(owner, body.get('filename'), body.get('bytes'), body.get('formatForm'),file_id=body.get('fileId'))
            signed = self.signer.presigned_put_object(self.bucket, record['stagingKey'], expires=timedelta(minutes=15))
            handler.json_response(201, {'drawing': record, 'uploadUrl': signed})
            return
        if len(parts) >= 3 and parts[:2] == ['v1', 'drawings']:
            record = self.drawing(owner, parts[2])
            action = parts[3] if len(parts) == 4 else ''
            if method == 'GET' and len(parts) == 3:
                handler.json_response(200, record)
                return
            if method == 'DELETE' and len(parts) == 3:
                self.db.drawings.update_one({'id': record['id'], 'ownerId': owner}, {'$set': {'status': 'deleted'}})
                self.fail_queued(owner,[record['id']])
                handler.json_response(200, {'deleted': True})
                return
            if method == 'POST' and action == 'complete-upload':
                handler.json_response(200, self.finalize(owner, record['id']))
                return
            if method == 'POST' and action == 'download-urls':
                if 'sha256' not in record:
                    fail(409, 'SOURCE_NOT_READY', 'File chưa sẵn sàng.')
                job = self.db.jobs.find_one({'id': record.get('currentJobId'), 'ownerId': owner, 'status': 'succeeded'})
                keys = {'source': record['sourceKey']}
                if job:
                    keys.update(job.get('artifactKeys', {}))
                    keys['metadata.json'] = job['metadataKey']
                handler.json_response(200, {'urls': {name: self.url(key) for name, key in keys.items()}, 'expiresIn': 900})
                return
            if method == 'POST' and action == 'conversions':
                options=self.body(handler)
                if set(options)-{'force'} or type(options.get('force',False)) is not bool:
                    fail(400,'INVALID_OPTIONS','Only force=true|false is accepted.')
                handler.json_response(202, self.submit(owner, {'sourceVersionId': record['id'], 'formatForm': record['formatForm'], 'formatTo': 'THREEJSVIEW', 'mode': 'geometry'},force=options.get('force',False)))
                return
        if method == 'POST' and path == '/v1/documents':
            # Exported editor snapshots use the same object-store flow.
            form = parse_qs(url.query).get('formatForm', [''])[0]
            length = handler.content_length(self.max_upload)
            record = self.new_drawing(owner, 'source.'+('cadview' if form=='THREEJSVIEW' else form.lower()), length, form, kind='snapshot')
            with tempfile.TemporaryDirectory(prefix='cad-snapshot-') as temp:
                file = Path(temp)/'source'
                remaining = length
                with file.open('wb') as stream:
                    while remaining:
                        chunk = handler.rfile.read(min(1024*1024, remaining))
                        if not chunk:
                            fail(400, 'TRUNCATED_UPLOAD', 'Snapshot truncated.')
                        stream.write(chunk)
                        remaining -= len(chunk)
                self.objects.fput_object(self.bucket, record['stagingKey'], str(file))
            handler.json_response(201, self.finalize(owner, record['id']))
            return
        if method == 'GET' and len(parts) == 3 and parts[:2] == ['v1', 'documents']:
            handler.json_response(200, self.document(self.drawing(owner, parts[2])))
            return
        if method == 'POST' and path in ('/v1/conversions', '/v1/conversions/preflight'):
            request = self.body(handler)
            assessment = preflight(request)
            source = self.drawing(owner, request['sourceVersionId'])
            if source['formatForm'] != request['formatForm'] or 'sha256' not in source:
                fail(409, 'SOURCE_NOT_READY', 'Nguồn chưa sẵn sàng.')
            handler.json_response(200 if path.endswith('/preflight') else 202,
                                  {**assessment, 'sourceVersionId': source['id']} if path.endswith('/preflight') else self.submit(owner, request))
            return
        if method == 'GET' and len(parts) in (3, 5, 6) and parts[:2] == ['v1', 'jobs']:
            record = self.db.jobs.find_one({'id': parts[2], 'ownerId': owner})
            if not record:
                fail(404, 'NOT_FOUND', 'Không tìm thấy job.')
            self.drawing(owner, record['sourceVersionId'])
            if len(parts) == 3:
                handler.json_response(200, self.public_job(record))
                return
            if parts[3] == 'artifacts' and record['status'] == 'succeeded':
                key = record.get('artifactKeys', {}).get(parts[4])
                if key:
                    handler.json_response(200, {'url': self.url(key), 'expiresIn': 900})
                    return
        fail(404, 'NOT_FOUND', 'Route not found.')
