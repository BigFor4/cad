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
from urllib.parse import parse_qs, urlencode, urlsplit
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

    def sign_in(self, provider, profile, mode='login', cookie='', tamper=False):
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
        return location, cookies.get('cad_session', '')

    @staticmethod
    def google(email, verified=True, subject=None):
        return {'info': {'sub': subject or uuid.uuid4().hex, 'email': email, 'email_verified': verified, 'name': 'Google User'}}

    def register(self, email, password='test-password-123'):
        self.assertEqual(self.call('POST', '/auth/register', {'name': 'Password User', 'email': email, 'password': password})[0], 201)

    def login(self, identifier, password):
        status, user, cookies, _ = self.call('POST', '/auth/login', {'email': identifier, 'password': password})
        return status, user, cookies.get('cad_session', '')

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

    def test_providers_listed_only_when_configured(self):
        providers = self.call('GET', '/auth/providers')[1]['providers']
        self.assertEqual([p['id'] for p in providers], ['google', 'github', 'facebook'])


if __name__ == '__main__':
    unittest.main()
