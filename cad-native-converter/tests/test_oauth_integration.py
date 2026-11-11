"""Sign-in with Google/GitHub/Facebook, account linking and password methods against real MongoDB.

Enabled with CAD_INTEGRATION=1 (same resources as test_cloud_integration). A local fake provider
serves the token and profile endpoints, so no real Google/GitHub/Facebook application is needed.
"""
import http.client
import json
import os
import threading
import unittest
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import re
import time
from urllib.parse import parse_qs, quote, urlencode, urlsplit
from urllib.request import urlopen

from cad_native.server import Server

PROFILES = {}  # access token -> profile document served by the fake provider


class FakeProvider(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def reply(self, body, status=200):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        form = parse_qs(self.rfile.read(int(self.headers['Content-Length'])).decode())
        code = form.get('code', [''])[0]
        self.reply({'access_token': 'token-' + code} if code in PROFILES else {'error': 'bad_code'}, 200 if code in PROFILES else 400)

    def do_GET(self):
        token = self.headers.get('Authorization', '').removeprefix('Bearer token-')
        profile = PROFILES.get(token)
        if profile is None:
            return self.reply({'error': 'unauthorized'}, 401)
        path = urlsplit(self.path).path
        self.reply(profile.get('emails', []) if path.endswith('/emails') else profile['info'])


@unittest.skipUnless(os.environ.get('CAD_INTEGRATION') == '1', 'Requires real MongoDB and MinIO')
class OAuthIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.provider = ThreadingHTTPServer(('127.0.0.1', 0), FakeProvider)
        threading.Thread(target=cls.provider.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{cls.provider.server_port}'
        cls.saved = dict(os.environ)
        for name in ('GOOGLE', 'GITHUB', 'FACEBOOK'):
            os.environ[f'CAD_OAUTH_{name}_CLIENT_ID'] = f'{name.lower()}-client'
            os.environ[f'CAD_OAUTH_{name}_CLIENT_SECRET'] = 'secret'
            os.environ[f'CAD_OAUTH_{name}_AUTHORIZE_URL'] = base + '/authorize'
            os.environ[f'CAD_OAUTH_{name}_TOKEN_URL'] = base + '/token'
            os.environ[f'CAD_OAUTH_{name}_USERINFO_URL'] = base + '/userinfo'
        os.environ['CAD_OAUTH_GITHUB_EMAILS_URL'] = base + '/user/emails'
        from cad_native.cloud import CloudStore
        cls.store = CloudStore()
        cls.server = Server(('127.0.0.1', 0), cls.store)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.origin = cls.store.origin

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.server.server_close(); cls.store.close()
        cls.provider.shutdown(); cls.provider.server_close()
        os.environ.clear(); os.environ.update(cls.saved)

    def call(self, method, path, body=None, cookie=''):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=30)
        headers = {'Content-Type': 'application/json', 'Cookie': cookie, 'X-CAD-Request': '1'}
        connection.request(method, path, json.dumps(body or {}) if method == 'POST' else None, headers)
        response = connection.getresponse()
        raw = response.read()
        cookies = {c.split('=', 1)[0]: c.split(';')[0] for c in response.headers.get_all('Set-Cookie') or []}
        result = response.status, (json.loads(raw) if raw else None), cookies, response.getheader('Location', '')
        connection.close()
        return result

    def sign_in(self, provider, profile, mode='login', cookie='', tamper=False, full=False):
        code = uuid.uuid4().hex
        PROFILES[code] = profile
        status, _, cookies, location = self.call('GET', f'/auth/oauth/{provider}/start?mode={mode}', cookie=cookie)
        self.assertEqual(status, 302)
        state = parse_qs(urlsplit(location).query)['state'][0]
        held = cookies['cad_oauth'] if not tamper else 'cad_oauth=someone-else'
        status, _, cookies, location = self.call(
            'GET', f'/auth/oauth/{provider}/callback?' + urlencode({'code': code, 'state': state}),
            cookie='; '.join(filter(None, [held, cookie])))
        self.assertEqual(status, 302)
        return (location, cookies) if full else (location, cookies.get('cad_session', ''))

    @staticmethod
    def mails(address):
        query = quote(f'to:"{address}"')
        with urlopen(f'http://127.0.0.1:8025/api/v1/search?query={query}') as response:
            return json.load(response)['messages']

    def mail_link(self, address, page):
        for message in self.mails(address):
            with urlopen('http://127.0.0.1:8025/api/v1/message/' + message['ID']) as response:
                text = json.load(response)['Text']
            for link in re.findall(r'https?://\S+', text):
                if '/' + page + '?' in link:
                    return parse_qs(urlsplit(link).query)['token'][0]
        self.fail(f'no {page} link mailed to {address}')

    def enable_two_factor(self, cookie):
        from cad_native.cloud import totp_code
        status, setup, _, _ = self.call('POST', '/auth/2fa-setup', {}, cookie)
        self.assertEqual(status, 200)
        self.assertTrue(setup['uri'].startswith('otpauth://totp/'))
        wrong = '000000' if totp_code(setup['secret'], int(time.time()) // 30) != '000000' else '111111'
        self.assertEqual(self.call('POST', '/auth/2fa-enable', {'code': wrong}, cookie)[1]['error']['code'], 'INVALID_2FA_CODE')
        step = int(time.time()) // 30
        status, enabled, _, _ = self.call('POST', '/auth/2fa-enable', {'code': totp_code(setup['secret'], step)}, cookie)
        self.assertEqual((status, enabled['user']['twoFactor'], len(enabled['recoveryCodes'])), (200, True, 10))
        return setup['secret'], step, enabled['recoveryCodes']

    @staticmethod
    def google(email, verified=True, subject=None):
        return {'info': {'sub': subject or uuid.uuid4().hex, 'email': email, 'email_verified': verified, 'name': 'Google User'}}

    def register(self, email, password='test-password-123'):
        self.assertEqual(self.call('POST', '/auth/register', {'name': 'Password User', 'email': email, 'password': password})[0], 201)

    def login(self, identifier, password):
        status, user, cookies, _ = self.call('POST', '/auth/login', {'email': identifier, 'password': password})
        return status, user, cookies.get('cad_session', '')

    def setUp(self):
        # Dedicated test database: the per-IP sign-in limit would otherwise trip across tests.
        self.store.db.limits.delete_many({})

    def tearDown(self):
        users = list(self.store.db.users.find({'email': {'$regex': r'@oauth\.example$'}}))
        for user in users:
            self.store.db.sessions.delete_many({'userId': user['id']})
            self.store.db.tokens.delete_many({'userId': user['id']})
        self.store.db.users.delete_many({'email': {'$regex': r'@oauth\.example$'}})

    def test_new_google_account_then_password_and_username_both_sign_in(self):
        email = f'g-{uuid.uuid4().hex[:8]}@oauth.example'
        location, cookie = self.sign_in('google', self.google(email))
        self.assertEqual(location, self.origin + '/files')
        status, me, _, _ = self.call('GET', '/auth/me', cookie=cookie)
        self.assertEqual((status, me['email'], me['verified'], me['hasPassword']), (200, email, True, False))
        self.assertEqual([i['provider'] for i in me['identities']], ['google'])
        self.assertEqual(self.login(email, 'whatever-password')[0], 401)  # no password yet
        self.assertEqual(self.call('POST', '/auth/change-password', {'currentPassword': 'x', 'password': 'new-password-123'}, cookie)[1]['error']['code'], 'PASSWORD_NOT_SET')
        status, me, _, _ = self.call('POST', '/auth/set-password', {'password': 'chosen-password-1'}, cookie)
        self.assertEqual((status, me['hasPassword']), (200, True))
        self.assertEqual(self.call('POST', '/auth/set-password', {'password': 'chosen-password-1'}, cookie)[1]['error']['code'], 'PASSWORD_ALREADY_SET')
        name = 'user' + uuid.uuid4().hex[:8]
        status, me, _, _ = self.call('POST', '/auth/profile', {'username': name.upper(), 'name': 'Renamed'}, cookie)
        self.assertEqual((status, me['username'], me['name']), (200, name, 'Renamed'))
        self.assertEqual(self.login(email, 'chosen-password-1')[0], 200)
        self.assertEqual(self.login(name, 'chosen-password-1')[0], 200)
        location, again = self.sign_in('google', {'info': {**self.google(email)['info'], 'sub': me['identities'] and self.store.db.users.find_one({'email': email})['identities'][0]['subject']}})
        self.assertTrue(again)  # the same Google account still signs in
        other = f'o-{uuid.uuid4().hex[:8]}@oauth.example'
        _, other_cookie = self.sign_in('google', self.google(other))
        self.assertEqual(self.call('POST', '/auth/profile', {'username': name}, other_cookie)[1]['error']['code'], 'USERNAME_EXISTS')
        self.assertEqual(self.call('POST', '/auth/profile', {'username': 'x'}, other_cookie)[1]['error']['code'], 'INVALID_USERNAME')

    def test_verified_provider_email_joins_password_account_and_unverified_password_is_removed(self):
        email = f'p-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        self.store.db.users.update_one({'email': email}, {'$set': {'verified': True}})
        _, cookie = self.sign_in('google', self.google(email))
        me = self.call('GET', '/auth/me', cookie=cookie)[1]
        self.assertEqual(([i['provider'] for i in me['identities']], me['hasPassword']), (['google'], True))
        self.assertEqual(self.login(email, 'test-password-123')[0], 200)  # both ways work
        squatted = f's-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(squatted, 'attacker-password-1')
        _, cookie = self.sign_in('google', self.google(squatted))
        me = self.call('GET', '/auth/me', cookie=cookie)[1]
        self.assertEqual((me['verified'], me['hasPassword']), (True, False))
        self.assertEqual(self.login(squatted, 'attacker-password-1')[0], 401)

    def test_unverified_provider_email_and_foreign_state_are_refused(self):
        email = f'f-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        location, cookie = self.sign_in('facebook', {'info': {'id': uuid.uuid4().hex, 'email': email, 'name': 'FB'}})
        self.assertEqual((location, cookie), (self.origin + '/login?oauthError=OAUTH_EMAIL_IN_USE', ''))
        location, cookie = self.sign_in('google', self.google(f'n-{uuid.uuid4().hex[:8]}@oauth.example'), tamper=True)
        self.assertEqual((location, cookie), (self.origin + '/login?oauthError=OAUTH_STATE_INVALID', ''))
        location, _ = self.sign_in('github', {'info': {'id': 7, 'login': 'octo'}, 'emails': []})
        self.assertEqual(location, self.origin + '/login?oauthError=OAUTH_EMAIL_REQUIRED')

    def test_link_and_unlink_keep_one_sign_in_method(self):
        email = f'l-{uuid.uuid4().hex[:8]}@oauth.example'
        github = {'info': {'id': int(uuid.uuid4().int % 10**9), 'login': 'linker'},
                  'emails': [{'email': f'gh-{uuid.uuid4().hex[:6]}@oauth.example', 'primary': True, 'verified': True}]}
        _, cookie = self.sign_in('google', self.google(email))
        location, _ = self.sign_in('github', github, mode='link', cookie=cookie)
        self.assertEqual(location, self.origin + '/account?oauthLinked=github')
        me = self.call('GET', '/auth/me', cookie=cookie)[1]
        self.assertEqual(sorted(i['provider'] for i in me['identities']), ['github', 'google'])
        _, github_cookie = self.sign_in('github', github)
        self.assertEqual(self.call('GET', '/auth/me', cookie=github_cookie)[1]['id'], me['id'])
        self.assertEqual(self.call('POST', '/auth/unlink', {'provider': 'google'}, cookie)[0], 200)
        self.assertEqual(self.call('POST', '/auth/unlink', {'provider': 'github'}, cookie)[1]['error']['code'], 'LAST_SIGN_IN_METHOD')
        other = f'x-{uuid.uuid4().hex[:8]}@oauth.example'
        _, other_cookie = self.sign_in('google', self.google(other))
        location, _ = self.sign_in('github', github, mode='link', cookie=other_cookie)
        self.assertEqual(location, self.origin + '/account?oauthError=OAUTH_LINKED_ELSEWHERE')

    def test_password_change_sends_security_email(self):
        email = f'm-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        status, _, cookie = self.login(email, 'test-password-123')
        self.assertEqual(self.call('POST', '/auth/change-password', {'currentPassword': 'wrong-password', 'password': 'next-password-123'}, cookie)[1]['error']['code'], 'WRONG_PASSWORD')
        self.assertEqual(self.call('POST', '/auth/change-password', {'currentPassword': 'test-password-123', 'password': 'next-password-123'}, cookie)[0], 200)
        with urlopen('http://127.0.0.1:8025/api/v1/messages') as response:
            messages = json.load(response)['messages']
        subjects = [m['Subject'] for m in messages if any(to['Address'] == email for to in m['To'])]
        self.assertIn('CAD Native - Mật khẩu đã thay đổi', subjects)
        self.assertEqual(self.login(email, 'next-password-123')[0], 200)

    def test_providers_listed_with_enabled_flag(self):
        providers = self.call('GET', '/auth/providers')[1]['providers']
        self.assertEqual([(p['id'], p['enabled']) for p in providers], [('google', True), ('github', True), ('facebook', True)])
        saved = os.environ.pop('CAD_OAUTH_FACEBOOK_CLIENT_ID')
        try:
            providers = self.call('GET', '/auth/providers')[1]['providers']
            self.assertEqual([p['enabled'] for p in providers], [True, True, False])
            status, _, _, location = self.call('GET', '/auth/oauth/facebook/start?mode=login')
            self.assertEqual((status, location), (302, self.origin + '/login?oauthError=OAUTH_DISABLED'))
        finally:
            os.environ['CAD_OAUTH_FACEBOOK_CLIENT_ID'] = saved

    def test_two_factor_password_recovery_and_provider_sign_in(self):
        from cad_native.cloud import totp_code
        email = f't-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        _, _, cookie = self.login(email, 'test-password-123')
        _, _, other = self.login(email, 'test-password-123')
        secret, step, codes = self.enable_two_factor(cookie)
        self.assertEqual(self.call('GET', '/auth/me', cookie=other)[0], 401)  # older sessions signed out
        self.assertEqual(self.call('GET', '/auth/me', cookie=cookie)[0], 200)
        status, body, cookies, _ = self.call('POST', '/auth/login', {'email': email, 'password': 'test-password-123'})
        self.assertEqual((status, body, 'cad_session' in cookies), (200, {'twoFactorRequired': True}, False))
        pending = cookies['cad_2fa']
        self.assertEqual(self.call('POST', '/auth/login-2fa', {'code': totp_code(secret, step)}, pending)[1]['error']['code'], 'INVALID_2FA_CODE')  # replay
        status, body, cookies, _ = self.call('POST', '/auth/login-2fa', {'code': totp_code(secret, step + 1)}, pending)
        self.assertEqual((status, body['next'], body['user']['email']), (200, '/files', email))
        self.assertEqual(self.call('GET', '/auth/me', cookie=cookies['cad_session'])[0], 200)
        self.assertEqual(self.call('POST', '/auth/login-2fa', {'code': '123456'}, pending)[1]['error']['code'], 'TWO_FACTOR_EXPIRED')
        self.assertEqual(self.call('POST', '/auth/login-2fa', {'code': '123456'})[1]['error']['code'], 'TWO_FACTOR_EXPIRED')
        pending = self.call('POST', '/auth/login', {'email': email, 'password': 'test-password-123'})[2]['cad_2fa']
        status, body, cookies, _ = self.call('POST', '/auth/login-2fa', {'code': codes[0].upper()}, pending)
        self.assertEqual((status, body['user']['recoveryCodesLeft']), (200, 9))
        pending = self.call('POST', '/auth/login', {'email': email, 'password': 'test-password-123'})[2]['cad_2fa']
        self.assertEqual(self.call('POST', '/auth/login-2fa', {'code': codes[0]}, pending)[1]['error']['code'], 'INVALID_2FA_CODE')
        for _ in range(4):
            self.call('POST', '/auth/login-2fa', {'code': 'ffffffff'}, pending)
        self.assertEqual(self.call('POST', '/auth/login-2fa', {'code': codes[1]}, pending)[1]['error']['code'], 'TWO_FACTOR_EXPIRED')
        subjects = [m['Subject'] for m in self.mails(email)]
        self.assertIn('CAD Native - Đã bật xác thực 2 lớp', subjects)
        self.assertIn('CAD Native - Đã dùng mã dự phòng', subjects)
        # New recovery codes replace the old ones; disabling needs a valid code.
        status, body, _, _ = self.call('POST', '/auth/2fa-recovery-codes', {'code': codes[2]}, cookie)
        self.assertEqual((status, body['user']['recoveryCodesLeft']), (200, 10))
        self.assertEqual(self.call('POST', '/auth/2fa-disable', {'code': codes[3]}, cookie)[1]['error']['code'], 'INVALID_2FA_CODE')
        status, body, _, _ = self.call('POST', '/auth/2fa-disable', {'code': body['recoveryCodes'][0]}, cookie)
        self.assertEqual((status, body['twoFactor']), (200, False))
        self.assertEqual(self.login(email, 'test-password-123')[0], 200)
        # A provider sign-in also asks for the second factor.
        google = self.google(f'tg-{uuid.uuid4().hex[:8]}@oauth.example')
        _, gcookie = self.sign_in('google', google)
        gsecret, gstep, _ = self.enable_two_factor(gcookie)
        location, cookies = self.sign_in('google', google, full=True)
        self.assertEqual((location, 'cad_session' in cookies), (self.origin + '/login?twoFactor=1', False))
        status, body, cookies, _ = self.call('POST', '/auth/login-2fa', {'code': totp_code(gsecret, gstep + 1)}, cookies['cad_2fa'])
        self.assertEqual((status, body['user']['email']), (200, google['info']['email']))

    def test_sessions_are_listed_and_revoked(self):
        email = f'v-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        a, b = self.login(email, 'test-password-123')[2], self.login(email, 'test-password-123')[2]
        items = self.call('GET', '/auth/sessions', cookie=a)[1]['items']
        self.assertEqual((len(items), [i['current'] for i in items]), (2, [True, False]))
        self.assertEqual(self.call('POST', '/auth/revoke-session', {'id': items[1]['id']}, a)[0], 200)
        self.assertEqual(self.call('GET', '/auth/me', cookie=b)[0], 401)
        self.assertEqual(self.call('POST', '/auth/revoke-session', {'id': 'missing'}, a)[0], 404)
        c = self.login(email, 'test-password-123')[2]
        self.assertEqual(self.call('POST', '/auth/revoke-other-sessions', {}, a)[1], {'revoked': 1})
        self.assertEqual((self.call('GET', '/auth/me', cookie=c)[0], self.call('GET', '/auth/me', cookie=a)[0]), (401, 200))
        own = self.call('GET', '/auth/sessions', cookie=a)[1]['items'][0]['id']
        status, _, cookies, _ = self.call('POST', '/auth/revoke-session', {'id': own}, a)
        self.assertEqual((status, cookies.get('cad_session')), (200, 'cad_session='))
        self.assertEqual(self.call('GET', '/auth/me', cookie=a)[0], 401)

    def test_email_changes_only_after_new_address_confirms(self):
        email, new = f'e-{uuid.uuid4().hex[:8]}@oauth.example', f'n-{uuid.uuid4().hex[:8]}@oauth.example'
        taken = f'k-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        self.register(taken)
        cookie = self.login(email, 'test-password-123')[2]
        self.assertEqual(self.call('POST', '/auth/change-email', {'email': new, 'password': 'wrong-password'}, cookie)[1]['error']['code'], 'WRONG_PASSWORD')
        self.assertEqual(self.call('POST', '/auth/change-email', {'email': taken, 'password': 'test-password-123'}, cookie)[1]['error']['code'], 'EMAIL_EXISTS')
        self.assertEqual(self.call('POST', '/auth/change-email', {'email': email, 'password': 'test-password-123'}, cookie)[1]['error']['code'], 'SAME_EMAIL')
        status, body, _, _ = self.call('POST', '/auth/change-email', {'email': new.upper(), 'password': 'test-password-123'}, cookie)
        self.assertEqual((status, body), (200, {'pendingEmail': new}))
        self.assertEqual(self.call('GET', '/auth/me', cookie=cookie)[1]['email'], email)
        token = self.mail_link(new, 'confirm-email')
        self.assertEqual(self.call('POST', '/auth/confirm-email', {'token': token})[0], 200)
        self.assertEqual(self.call('POST', '/auth/confirm-email', {'token': token})[0], 400)
        me = self.call('GET', '/auth/me', cookie=cookie)[1]
        self.assertEqual((me['email'], me['verified']), (new, True))
        self.assertEqual((self.login(new, 'test-password-123')[0], self.login(email, 'test-password-123')[0]), (200, 401))
        subjects = [m['Subject'] for m in self.mails(email)]
        self.assertIn('CAD Native - Yêu cầu đổi email', subjects)
        self.assertIn('CAD Native - Email đăng nhập đã thay đổi', subjects)

    def test_delete_account_removes_user_sessions_and_drawings(self):
        email = f'd-{uuid.uuid4().hex[:8]}@oauth.example'
        self.register(email)
        status, user, cookie = self.login(email, 'test-password-123')
        status, upload, _, _ = self.call('POST', '/v1/drawings/uploads', {'filename': 'a.cadview', 'bytes': 10, 'formatForm': 'THREEJSVIEW'}, cookie)
        self.assertEqual(status, 201)
        self.assertEqual(self.call('POST', '/auth/delete-account', {'password': 'wrong-password'}, cookie)[1]['error']['code'], 'WRONG_PASSWORD')
        status, _, cookies, _ = self.call('POST', '/auth/delete-account', {'password': 'test-password-123'}, cookie)
        self.assertEqual((status, cookies.get('cad_session')), (200, 'cad_session='))
        self.assertEqual(self.call('GET', '/auth/me', cookie=cookie)[0], 401)
        self.assertEqual(self.login(email, 'test-password-123')[0], 401)
        self.assertIsNone(self.store.db.users.find_one({'id': user['id']}))
        self.assertEqual(self.store.db.files.count_documents({'ownerId': user['id']}), 0)
        self.assertEqual(self.store.db.drawings.count_documents({'ownerId': user['id'], 'accountDeleted': {'$ne': True}}), 0)
        self.assertIn('CAD Native - Tài khoản đã bị xoá', [m['Subject'] for m in self.mails(email)])
        self.store.db.drawings.delete_many({'ownerId': user['id']})
        google = f'dg-{uuid.uuid4().hex[:8]}@oauth.example'
        _, gcookie = self.sign_in('google', self.google(google))
        self.enable_two_factor(gcookie)
        self.assertEqual(self.call('POST', '/auth/delete-account', {'confirm': 'someone@else.example'}, gcookie)[1]['error']['code'], 'CONFIRM_MISMATCH')
        self.assertEqual(self.call('POST', '/auth/delete-account', {'confirm': google}, gcookie)[1]['error']['code'], 'INVALID_2FA_CODE')
        self.assertEqual(self.store.db.users.count_documents({'email': google}), 1)


if __name__ == '__main__':
    unittest.main()
