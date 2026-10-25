import http.client
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest

from cad_native.__main__ import write_json
from cad_native.server import Server, Store
from cad_native.versions import READABLE


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.store = Store(cls.temp.name, max_upload=1024, max_jobs=1, timeout=10)
        cls.server = Server(('127.0.0.1', 0), cls.store, 'test-secret')
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.store.close()
        cls.temp.cleanup()

    def request(self, method, path, body=None, auth=True, headers=None):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=15)
        values = {'Content-Type': 'application/octet-stream'}
        if auth:
            values['Authorization'] = 'Bearer test-secret'
        values.update(headers or {})
        connection.request(method, path, body, values)
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response.status, json.loads(data)

    def test_health_public_api_authenticated(self):
        self.assertEqual(self.request('GET', '/healthz', auth=False)[0], 200)
        self.assertEqual(self.request('GET', '/v1/capabilities', auth=False)[0], 401)
        status, data = self.request('GET', '/v1/capabilities')
        self.assertEqual(status, 200)
        self.assertEqual(len(data['versions']), 13)
        self.assertEqual({v['header'] for v in data['versions'] if v['read'] == 'partial'}, READABLE)
        self.assertFalse(data['operations']['dwgWrite'])

    def test_docs_runtime_and_proposal_are_distinct(self):
        connection = http.client.HTTPConnection('127.0.0.1', self.server.server_port)
        connection.request('GET', '/docs')
        response = connection.getresponse()
        html = response.read().decode('utf-8')
        self.assertEqual(response.status, 200)
        self.assertIn("script-src 'self'", response.getheader('Content-Security-Policy'))
        self.assertIn('API CONSOLE', html)
        connection.close()
        status, runtime = self.request('GET', '/openapi.json', auth=False)
        self.assertEqual(status, 200)
        self.assertEqual(sum(len(methods) for methods in runtime['paths'].values()), 10)
        self.assertEqual(runtime['paths']['/v1/conversions']['post']['x-implementation-status'],'implemented-subset')
        status, proposal = self.request('GET', '/openapi-proposal.json', auth=False)
        self.assertEqual(status, 200)
        schema = proposal['paths']['/v1/conversions']['post']['requestBody']['content']['application/json']['schema']
        keys = schema['properties']['formatTo']['enum']
        self.assertEqual(keys, ['DWG', 'DXF', 'DWF', 'DWFx', 'SVG', 'PDF', 'THREEJSVIEW'])
        self.assertEqual(schema['properties']['formatForm']['enum'], keys)
        self.assertEqual(schema['required'], ['sourceVersionId', 'formatForm', 'formatTo'])
        self.assertNotIn('targetFormat', schema['properties'])
        self.assertEqual(self.request('POST', '/v1/conversions', b'{}')[0], 415)

    def test_recognition_is_not_decode_support(self):
        status, result = self.request('POST', '/v1/drawings', b'AC1027'+b'\0'*100)
        self.assertEqual(status, 422)
        self.assertEqual(result['error']['code'], 'UNSUPPORTED_DWG_VERSION')
        self.assertEqual(self.request('POST', '/v1/drawings', b'NOTDWG')[0], 422)

    def test_upload_limits_media_options_and_queue(self):
        self.assertEqual(self.request('POST', '/v1/drawings', b'x'*1025)[0], 413)
        self.assertEqual(self.request('POST', '/v1/drawings', b'AC1032', headers={'Content-Type': 'multipart/form-data'})[0], 415)
        self.assertEqual(self.request('POST', '/v1/drawings?strict=true', b'AC1032')[0], 400)
        self.assertTrue(self.store.slots.acquire(blocking=False))
        try:
            self.assertEqual(self.request('POST', '/v1/drawings', b'AC1032')[0], 429)
        finally:
            self.store.slots.release()

    def test_corrupt_native_job_fails_without_publishing_artifacts(self):
        status, job = self.request('POST', '/v1/drawings', b'AC1032'+b'\0'*250)
        self.assertEqual(status, 202)
        deadline = time.monotonic()+10
        while time.monotonic() < deadline:
            status, current = self.request('GET', job['statusUrl'])
            if current['status'] == 'failed':
                break
            time.sleep(0.05)
        self.assertEqual(current['status'], 'failed')
        self.assertEqual(current['error']['code'], 'NATIVE_READ_FAILED')
        self.assertEqual(self.request('GET', job['statusUrl']+'/artifacts/report.json')[0], 409)
        self.assertEqual(self.request('GET', '/v1/jobs/../../worker.log')[0], 404)

    def test_restart_marks_interrupted_job_failed(self):
        with tempfile.TemporaryDirectory() as directory:
            job_id = 'a'*32
            path = Path(directory)/job_id
            path.mkdir()
            write_json(path/'job.json', {'id': job_id, 'status': 'running'})
            store = Store(directory)
            try:
                result = store.get(job_id)
                self.assertEqual(result['status'], 'failed')
                self.assertEqual(result['error']['code'], 'SERVICE_RESTARTED')
            finally:
                store.close()

    def test_second_instance_cannot_change_active_jobs(self):
        with self.assertRaisesRegex(RuntimeError, 'already owns'):
            Store(self.temp.name)

    def test_format_pair_document_job_and_only_requested_output(self):
        snapshot={'schemaVersion':'threejsview-snapshot-v1','units':{'unit':'mm'},
            'layers':[{'id':'L','name':'Layer'}],'objects':[{'id':'edge','kind':'LineSegments','layerId':'L','positions':[0,0,0,3,4,0]}]}
        status,source=self.request('POST','/v1/documents?formatForm=THREEJSVIEW',json.dumps(snapshot).encode())
        self.assertEqual(status,201)
        body={'sourceVersionId':source['sourceVersionId'],'formatForm':'THREEJSVIEW','formatTo':'SVG'}
        headers={'Content-Type':'application/json'}
        status,assessment=self.request('POST','/v1/conversions/preflight',json.dumps(body).encode(),headers=headers)
        self.assertEqual(status,200)
        status,job=self.request('POST','/v1/conversions',json.dumps(body).encode(),headers=headers)
        self.assertEqual(status,202)
        deadline=time.monotonic()+10
        while time.monotonic()<deadline:
            _,state=self.request('GET',job['statusUrl'])
            if state['status'] in ('failed','succeeded'):break
            time.sleep(.05)
        self.assertEqual(state['status'],'succeeded',state)
        self.assertEqual({a['name'] for a in state['artifacts']},{'output.svg','metrics.json','report.json'})
        status,report=self.request('GET',job['statusUrl']+'/artifacts/report.json')
        self.assertEqual(status,200)
        self.assertEqual(report['metrics']['layers'][0]['totalLength3d'],5.)
        status,error=self.request('POST','/v1/conversions',json.dumps({**body,'formatTo':'DWG'}).encode(),headers=headers)
        self.assertEqual(status,422);self.assertEqual(error['error']['code'],'UNSUPPORTED_CONVERSION')
        status,error=self.request('POST','/v1/conversions',json.dumps({**body,'targetFormat':'SVG'}).encode(),headers=headers)
        self.assertEqual(status,400)
        status,error=self.request('POST','/v1/conversions',json.dumps({**body,'formatForm':'DXF'}).encode(),headers=headers)
        self.assertEqual(status,422);self.assertEqual(error['error']['code'],'SOURCE_FORMAT_MISMATCH')


if __name__ == '__main__':
    unittest.main()
