"""Real MongoDB/MinIO version lifecycle and in-place publication contract."""
import json
import os
import time
import unittest
from urllib.request import Request,urlopen
import test_cloud_integration as cloud
from cad_native.geometry import IDENTITY


@unittest.skipUnless(os.environ.get('CAD_INTEGRATION')=='1','Requires MongoDB and MinIO')
class VersioningTests(unittest.TestCase):
    setUpClass=classmethod(cloud.CloudIntegrationTests.setUpClass.__func__)
    tearDownClass=classmethod(cloud.CloudIntegrationTests.tearDownClass.__func__)
    request=cloud.CloudIntegrationTests.request
    account=cloud.CloudIntegrationTests.account

    def wait(self,job,cookie):
        for _ in range(150):
            status,result,_=self.request('GET',f'/v1/jobs/{job["id"]}',cookie=cookie)
            self.assertEqual(status,200,result)
            if result['status'] in ('succeeded','failed'):break
            time.sleep(.1)
        self.assertEqual(result['status'],'succeeded',result)
        return result

    def test_version_activation_stable_keys_downloads_and_deletion(self):
        user,cookie=self.account();other,foreign=self.account()
        def upload(length,file_id=None):
            payload=json.dumps({'schemaVersion':'threejsview-snapshot-v1','layers':[{'id':'L','name':'Test'}],
                'coordinates':{'viewToWcs':list(IDENTITY)},'objects':[{'id':'line','kind':'LineSegments','layerId':'L',
                    'matrix':list(IDENTITY),'positions':[0,0,0,length,4,0]}]}).encode()
            status,upload,_=self.request('POST','/v1/drawings/uploads',{'filename':'drawing.cadview','bytes':len(payload),
                'formatForm':'THREEJSVIEW',**({'fileId':file_id} if file_id else {})},cookie)
            self.assertEqual(status,201,upload)
            with urlopen(Request(upload['uploadUrl'],payload,method='PUT')):pass
            v=upload['drawing'];self.assertEqual(self.request('POST',f'/v1/drawings/{v["id"]}/complete-upload',cookie=cookie)[0],200)
            status,job,_=self.request('POST','/v1/conversions',{'sourceVersionId':v['id'],'formatForm':'THREEJSVIEW','formatTo':'THREEJSVIEW',
                'targetOptions':{'curveTolerance':{'value':.2,'unit':'drawing-unit'}}},cookie)
            self.assertEqual(status,202,job);self.wait(job,cookie)
            return v,payload,job
        first,payload1,job1=upload(3);file_id=first['id'];path=f'/v1/drawings/{file_id}'
        second,payload2,job2=upload(9,file_id)
        self.assertEqual((first['versionNumber'],second['versionNumber']),(1,2))
        self.assertEqual(self.request('GET',path,cookie=cookie)[1]['sourceVersionId'],first['id'])
        self.assertEqual(self.request('GET',path+'/versions',cookie=foreign)[0],404)
        self.assertEqual(self.request('POST',path+f'/versions/{second["id"]}/active',cookie=cookie)[0],200)
        self.assertEqual(self.request('GET',path,cookie=cookie)[1]['sourceVersionId'],second['id'])
        self.assertEqual(self.request('GET',path+'?version=1',cookie=cookie)[1]['currentJobId'],job1['id'])
        self.assertEqual(self.request('GET',path+'?version='+first['id'],cookie=cookie)[1]['sourceVersionId'],first['id'])
        self.assertEqual(self.request('GET',path+'?version='+other['id'],cookie=cookie)[0],404)
        listed=self.request('GET','/v1/drawings',cookie=cookie)[1]['items']
        self.assertEqual([(v['id'],v['versionCount']) for v in listed],[(file_id,2)])
        before=self.store.db.jobs.find_one({'id':job1['id']})
        original_request=self.store.read_json(before['requestKey'])
        self.assertEqual(original_request['targetOptions']['curveTolerance']['value'],.2)
        old_keys={v.object_name for v in self.store.objects.list_objects(self.store.bucket,prefix=first['prefix']+'/',recursive=True)}
        status,rebuilt,_=self.request('POST',path+f'/versions/{first["id"]}/rebuild',cookie=cookie)
        self.assertEqual(status,202,rebuilt);self.assertEqual(rebuilt['id'],job1['id']);self.wait(rebuilt,cookie)
        after=self.store.db.jobs.find_one({'id':job1['id']})
        self.assertEqual(before['artifactKeys'],after['artifactKeys']);self.assertEqual(before['metadataKey'],after['metadataKey'])
        self.assertEqual(self.store.read_json(after['requestKey'])['targetOptions'],original_request['targetOptions'])
        new_keys={v.object_name for v in self.store.objects.list_objects(self.store.bucket,prefix=first['prefix']+'/',recursive=True)}
        self.assertEqual(old_keys,new_keys)
        for selected,payload in ((None,payload2),(first['id'],payload1)):
            status,result,_=self.request('POST',path+'/downloads',{'format':'THREEJSVIEW',**({'version':selected} if selected else {})},cookie)
            self.assertEqual(status,200,result)
            with urlopen(result['url']) as response:self.assertEqual(response.read(),payload)
        for form,signature in (('SVG',b'<svg'),('PDF',b'%PDF-'),('DXF',b'0\nSECTION')):
            status,result,_=self.request('POST',path+'/downloads',{'format':form},cookie)
            self.assertEqual(status,202,result);self.wait(result['job'],cookie)
            status,signed,_=self.request('GET',f'/v1/jobs/{result["job"]["id"]}/artifacts/{result["artifact"]}',cookie=cookie)
            self.assertEqual(status,200)
            with urlopen(signed['url']) as response:self.assertTrue(response.read().replace(b'\r\n',b'\n').startswith(signature),form)
        self.assertEqual(self.request('DELETE',path+f'/versions/{first["id"]}',cookie=foreign)[0],404)
        self.assertEqual(self.request('DELETE',path+f'/versions/{second["id"]}',cookie=cookie)[0],200)
        self.assertEqual(self.request('GET',path,cookie=cookie)[1]['sourceVersionId'],first['id'])
        self.assertEqual(self.request('DELETE',path+f'/versions/{first["id"]}',cookie=cookie)[0],200)
        self.assertEqual(self.request('GET',path,cookie=cookie)[0],404)
        for account in (user,other):
            self.store.db.users.delete_one({'id':account['id']});self.store.db.sessions.delete_many({'userId':account['id']})

    def test_filename_inference_and_dwf_plot_conversion(self):
        from pathlib import Path
        from cad_native.cloud import utc
        user,cookie=self.account()
        payload=(Path(__file__).parents[1]/'E1 - Standard/blocks_and_tables.dwf').read_bytes()
        status,result,_=self.request('POST','/v1/drawings/uploads',{'filename':'SOURCE.DWF','bytes':len(payload)},cookie)
        self.assertEqual(status,201,result);drawing=result['drawing'];self.assertEqual(drawing['formatForm'],'DWF')
        with urlopen(Request(result['uploadUrl'],payload,method='PUT')):pass
        path=f'/v1/drawings/{drawing["id"]}'
        self.assertEqual(self.request('POST',path+'/complete-upload',cookie=cookie)[0],200)
        # Private datetime verification fields must not break public JSON serialization.
        self.store.db.drawings.update_one({'id':drawing['id']},{'$set':{'verifyUntil':utc()}})
        status,public,_=self.request('GET',path,cookie=cookie)
        self.assertEqual(status,200);self.assertNotIn('verifyUntil',public)
        status,signed,_=self.request('POST',path+'/downloads',{'format':'DWF'},cookie)
        self.assertEqual(status,200,signed)
        with urlopen(signed['url']) as response:self.assertEqual(response.read(),payload)
        status,converted,_=self.request('POST',path+'/downloads',{'format':'SVG'},cookie)
        self.assertEqual(status,202,converted);self.wait(converted['job'],cookie)
        status,signed,_=self.request('GET',f'/v1/jobs/{converted["job"]["id"]}/artifacts/{converted["artifact"]}',cookie=cookie)
        self.assertEqual(status,200)
        with urlopen(signed['url']) as response:self.assertTrue(response.read().startswith(b'<svg'))
        self.assertEqual(self.request('DELETE',path,cookie=cookie)[0],200)
        self.store.db.users.delete_one({'id':user['id']});self.store.db.sessions.delete_many({'userId':user['id']})


if __name__=='__main__':unittest.main()
