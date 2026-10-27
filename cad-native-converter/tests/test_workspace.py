import io,json,sys,types,unittest
from contextlib import nullcontext
from email.message import Message
from unittest.mock import patch
from cad_native.workspace import workspace_route
from cad_native.api_errors import ApiError
class Collection:
 def __init__(self,record):self.record=record
 def find_one(self,*args):return self.record
 def update_one(self,match,change):self.record.update(change.get('$set',{}))
class Store:
 def __init__(self):
  self.v={'id':'version','ownerId':'owner','sourceKey':'drawings/owner/version/source.dwg','currentJobId':'job'};self.file={'id':'file','ownerId':'owner'};self.blobs={}
  self.db=types.SimpleNamespace(drawings=Collection(self.v),files=Collection(self.file),jobs=Collection({'id':'job','generation':2,'ownerId':'owner'}))
 def locked_file(self,owner,file):assert owner=='owner' and file=='file';return nullcontext()
 def version(self,owner,file,identifier):assert owner=='owner' and identifier=='version';return self.v
 def put_json(self,key,state):self.blobs[key]=json.loads(json.dumps(state))
 def url(self,key):return 'signed:'+key
class Handler:
 def __init__(self,method,body=None):
  self.command=method;self.headers=Message();self.headers['Content-Type']='application/json';self.raw=json.dumps(body).encode();self.rfile=io.BytesIO(self.raw)
 def content_length(self,limit):assert len(self.raw)<=limit;return len(self.raw)
 def json_response(self,status,body):self.response=(status,body)
class WorkspaceTests(unittest.TestCase):
 def setUp(self):
  self.store=Store();self.cloud=patch.dict(sys.modules,{'cad_native.cloud':types.SimpleNamespace(stamp=lambda:'2026-10-27T00:00:00Z')});self.cloud.start();self.addCleanup(self.cloud.stop)
  self.body={'revision':0,'baseRevision':'job:2','state':{'schemaVersion':'cad-workspace-v1','changes':[],'added':[],'removed':[]}}
 def call(self,handler):workspace_route(self.store,handler,self.store.file,self.store.v);return handler.response[1]
 def test_save_get_revision_and_immutable_source(self):
  self.assertEqual(self.call(Handler('POST',self.body))['revision'],1);self.assertEqual(len(self.store.blobs),1);self.assertTrue(next(iter(self.store.blobs)).endswith('/workspace/1.json'));self.assertEqual(self.store.v['sourceKey'],'drawings/owner/version/source.dwg')
  saved=self.call(Handler('GET'));self.assertEqual(saved['baseRevision'],'job:2');self.assertTrue(saved['url'].startswith('signed:'));self.assertIn('updatedAt',self.store.file)
 def test_conflict_keeps_previous_save(self):
  self.call(Handler('POST',self.body))
  with self.assertRaises(ApiError) as error:self.call(Handler('POST',self.body))
  self.assertEqual(error.exception.status,409);self.assertEqual(len(self.store.blobs),1)
 def test_rebuilt_source_rejects_stale_edits(self):
  self.body['baseRevision']='job:1'
  with self.assertRaises(ApiError) as error:self.call(Handler('POST',self.body))
  self.assertEqual(error.exception.code,'WORKSPACE_BASE_CHANGED');self.assertFalse(self.store.blobs)
 def test_invalid_schema_and_keys(self):
  for value in ['bad',{'schemaVersion':'cad-workspace-v1','changes':[],'added':[],'removed':[],'__proto__':{}}]:
   self.body['state']=value
   with self.assertRaises(ApiError) as error:self.call(Handler('POST',self.body))
   self.assertEqual(error.exception.status,400)
 def test_empty_get(self):self.assertIsNone(self.call(Handler('GET'))['url'])
if __name__=='__main__':unittest.main()
