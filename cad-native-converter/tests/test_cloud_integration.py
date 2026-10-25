"""Real MongoDB + MinIO contract tests, enabled with CAD_INTEGRATION=1.

Use dedicated CAD_MONGO_DATABASE / CAD_MINIO_BUCKET test resources.
"""
import hashlib
import http.client
import json
import os
from pathlib import Path
import tempfile
import threading
import time
import unittest
from urllib.request import Request, urlopen
from urllib.parse import parse_qs, urlsplit
import re
import uuid

from cad_native.geometry import IDENTITY
from cad_native.server import Server


@unittest.skipUnless(os.environ.get('CAD_INTEGRATION') == '1', 'Requires real MongoDB and MinIO')
class CloudIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from cad_native.cloud import CloudStore
        cls.store = CloudStore()
        cls.server = Server(('127.0.0.1', 0), cls.store)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.store.close()

    def request(self, method, path, body=None, cookie='', protected=True, origin=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=30)
        headers = {'Content-Type': 'application/json', 'Cookie': cookie}
        if protected:
            headers['X-CAD-Request'] = '1'
        if origin:
            headers['Origin'] = origin
        connection.request(method, path, json.dumps(body or {}) if method == 'POST' else None, headers)
        response = connection.getresponse()
        result = response.status, json.loads(response.read()), response.getheader('Set-Cookie', '').split(';')[0]
        connection.close()
        return result

    def account(self):
        email = f'test-{uuid.uuid4().hex}@example.com'
        self.assertEqual(self.request('POST', '/auth/register', {'name': 'Integration', 'email': email, 'password': 'test-password-123'})[0], 201)
        status, user, cookie = self.request('POST', '/auth/login', {'email': email, 'password': 'test-password-123'})
        self.assertEqual(status, 200)
        return user, cookie

    def test_storage_ownership_immutable_upload_conversion_export_and_auth(self):
        user, cookie = self.account()
        other, other_cookie = self.account()
        self.assertEqual(self.request('POST', '/auth/logout', cookie=cookie, protected=False)[0], 403)
        self.assertEqual(self.request('POST', '/auth/logout', cookie=cookie, origin='https://evil.example')[0], 403)
        snapshot = {'schemaVersion': 'threejsview-snapshot-v1', 'layers': [{'id': 'L', 'name': 'Layer'}],
                    'coordinates': {'viewToWcs': list(IDENTITY)}, 'objects': [
                        {'id': 'line', 'kind': 'LineSegments', 'layerId': 'L', 'matrix': list(IDENTITY), 'positions': [0,0,0,3,4,0]}]}
        payload = json.dumps(snapshot).encode()
        status, upload, _ = self.request('POST', '/v1/drawings/uploads', {'filename': 'test.cadview', 'bytes': len(payload), 'formatForm': 'THREEJSVIEW'}, cookie)
        self.assertEqual(status, 201)
        identifier = upload['drawing']['id']
        with urlopen(Request(upload['uploadUrl'], payload, method='PUT'), timeout=30) as response:
            self.assertEqual(response.status, 200)
        status, source, _ = self.request('POST', f'/v1/drawings/{identifier}/complete-upload', cookie=cookie)
        self.assertEqual(status, 200, source)
        self.assertEqual(source['sha256'], hashlib.sha256(payload).hexdigest())
        # A still-valid PUT URL cannot mutate the canonical immutable source.
        with urlopen(Request(upload['uploadUrl'], b'changed', method='PUT'), timeout=30):
            pass
        self.assertEqual(self.request('POST', f'/v1/drawings/{identifier}/complete-upload', cookie=cookie)[1]['sha256'], source['sha256'])
        self.assertEqual(self.request('GET', f'/v1/documents/{identifier}', cookie=other_cookie)[0], 404)
        status, job, _ = self.request('POST', f'/v1/drawings/{identifier}/conversions', cookie=cookie)
        self.assertEqual(status, 202, job)
        # Repeated submission must select the same viewer job.
        self.assertEqual(self.request('POST', f'/v1/drawings/{identifier}/conversions', cookie=cookie)[1]['id'], job['id'])
        self.assertEqual(self.request('GET', f'/v1/jobs/{job["id"]}', cookie=other_cookie)[0], 404)
        for _ in range(100):
            _, converted, _ = self.request('GET', f'/v1/jobs/{job["id"]}', cookie=cookie)
            if converted['status'] in ('succeeded', 'failed'):
                break
            time.sleep(.2)
        self.assertEqual(converted['status'], 'succeeded', converted)
        self.assertEqual(self.request('POST', f'/v1/drawings/{identifier}/conversions', {'force':'true'}, cookie)[0],400)
        status, replacement, _ = self.request('POST', f'/v1/drawings/{identifier}/conversions', {'force':True}, cookie)
        self.assertEqual(status,202)
        self.assertEqual(replacement['id'],job['id'])
        self.assertEqual(replacement['sourceSha256'],source['sha256'])
        self.assertIn(self.request('GET', f'/v1/jobs/{job["id"]}', cookie=cookie)[1]['status'],('queued','running','succeeded'))
        for _ in range(100):
            _, renewed, _ = self.request('GET', f'/v1/jobs/{replacement["id"]}', cookie=cookie)
            if renewed['status'] in ('succeeded','failed'):break
            time.sleep(.2)
        self.assertEqual(renewed['status'],'succeeded',renewed)
        status, signed, _ = self.request('GET', f'/v1/jobs/{job["id"]}/artifacts/view.cadview', cookie=cookie)
        self.assertEqual(status, 200)
        with urlopen(signed['url'], timeout=30) as response:
            self.assertTrue(response.read().startswith(b'CADVIEW1'))
        record = self.store.db.jobs.find_one({'id': job['id']})
        self.assertNotIn('metrics', record)
        self.assertNotIn('report', record)
        self.assertTrue(self.store.read_json(record['metadataKey'])['artifactKeys'])
        _, urls, _ = self.request('POST', f'/v1/drawings/{identifier}/download-urls', cookie=cookie)
        with urlopen(urls['urls']['source']) as response:
            self.assertEqual(response.read(), payload)
        # Recover a durable export job left running by a terminated process.
        from datetime import timedelta
        from cad_native.cloud import utc, stamp
        recovery_id = uuid.uuid4().hex
        request_key = upload['drawing']['prefix']+f'/conversions/{recovery_id}/request.json'
        self.store.put_json(request_key, {'sourceVersionId': identifier, 'formatForm': 'THREEJSVIEW', 'formatTo': 'DXF'})
        canonical = self.store.drawing(user['id'], identifier)
        self.store.db.jobs.insert_one({'id': recovery_id, 'kind': 'conversion', 'ownerId': user['id'], 'sourceVersionId': identifier,
            'sourceKey': canonical['sourceKey'], 'sourceSha256': source['sha256'], 'requestKey': request_key,
            'formatForm': 'THREEJSVIEW', 'formatTo': 'DXF', 'status': 'running', 'attempt': 'terminated', 'attempts': 1,
            'leaseUntil': utc()-timedelta(seconds=1), 'createdAt': stamp(), 'complete': False, 'autocadComparisonVerified': False})
        for _ in range(100):
            recovered = self.store.db.jobs.find_one({'id': recovery_id})
            if recovered['status'] in ('succeeded', 'failed'):
                break
            time.sleep(.2)
        self.assertEqual(recovered['status'], 'succeeded', recovered)
        self.assertEqual(recovered['attempts'], 2)
        self.assertIn('output.dxf', recovered['artifactKeys'])
        _, files, _ = self.request('GET', '/v1/drawings?status=ready', cookie=cookie)
        self.assertIn(identifier, [v['id'] for v in files['items']])
        _, files, _ = self.request('GET', '/v1/drawings', cookie=other_cookie)
        self.assertNotIn(identifier, [v['id'] for v in files['items']])
        self.assertEqual(self.request('DELETE', f'/v1/drawings/{identifier}', cookie=other_cookie)[0], 404)
        self.assertEqual(self.request('DELETE', f'/v1/drawings/{identifier}', cookie=cookie)[0], 200)
        self.assertEqual(self.request('GET', f'/v1/jobs/{job["id"]}/artifacts/view.cadview', cookie=cookie)[0], 404)
        self.assertEqual(self.request('POST', '/auth/change-password', {'currentPassword': 'test-password-123', 'password': 'new-password-123'}, cookie)[0], 200)
        self.assertEqual(self.request('GET', '/auth/me', cookie=cookie)[0], 401)
        for account in (user, other):
            self.store.db.users.delete_one({'id': account['id']})
            self.store.db.sessions.delete_many({'userId': account['id']})
            self.store.db.tokens.delete_many({'userId': account['id']})

    def test_verification_and_password_reset_email_are_single_use(self):
        user, cookie = self.account()
        def email_token(page):
            with urlopen('http://127.0.0.1:8025/api/v1/messages') as response:
                messages = json.load(response)['messages']
            message = next(v for v in messages if any(to['Address'] == user['email'] for to in v['To']))
            with urlopen('http://127.0.0.1:8025/api/v1/message/'+message['ID']) as response:
                text = json.load(response)['Text']
            link = next(link for link in re.findall(r'https?://\S+', text) if '/'+page+'?' in link)
            return parse_qs(urlsplit(link).query)['token'][0]
        token = email_token('verify-email')
        self.assertEqual(self.request('POST', '/auth/verify-email', {'token': token})[0], 200)
        self.assertEqual(self.request('POST', '/auth/verify-email', {'token': token})[0], 400)
        self.assertTrue(self.request('GET', '/auth/me', cookie=cookie)[1]['verified'])
        self.assertEqual(self.request('POST', '/auth/forgot-password', {'email': user['email']})[0], 200)
        token = email_token('reset-password')
        self.assertEqual(self.request('POST', '/auth/reset-password', {'token': token, 'password': 'reset-password-123'})[0], 200)
        self.assertEqual(self.request('POST', '/auth/reset-password', {'token': token, 'password': 'reset-password-123'})[0], 400)
        self.assertEqual(self.request('GET', '/auth/me', cookie=cookie)[0], 401)
        self.assertEqual(self.request('POST', '/auth/login', {'email': user['email'], 'password': 'test-password-123'})[0], 401)
        self.assertEqual(self.request('POST', '/auth/login', {'email': user['email'], 'password': 'reset-password-123'})[0], 200)
        self.store.db.users.delete_one({'id': user['id']})
        self.store.db.sessions.delete_many({'userId': user['id']})
        self.store.db.tokens.delete_many({'userId': user['id']})


if __name__ == '__main__':
    unittest.main()
