import unittest
from types import SimpleNamespace
from cad_native.large_edits import merge,authorized_base
from cad_native.binary import DwgError

class Collection:
 def __init__(self,row):self.row=row
 def find_one(self,query):
  return self.row if all((self.row.get(k)!=v['$ne'] if isinstance(v,dict) else self.row.get(k)==v) for k,v in query.items()) else None

class LargeEditTests(unittest.TestCase):
 def test_overlay_replaces_only_the_exact_occurrence_and_keeps_unloaded_regions(self):
  base={'entities':[{'id':'first','handle':'AB','instancePath':['I1'],'layerId':'L'},
                    {'id':'second','handle':'AB','instancePath':['I2'],'layerId':'L'},
                    {'id':'unloaded','handle':'FF','instancePath':[],'layerId':'L'}],
        'layers':[{'id':'L'}]}
  patch={'entities':[{'id':'changed','layerId':'L'}],'layers':[{'id':'L'}]}
  result=merge(base,patch,[{'handle':'AB','instancePath':['I1']}])
  self.assertEqual([e['id'] for e in result['entities']],['second','unloaded','edited:changed'])
  self.assertEqual(len(base['entities']),3)
  with self.assertRaisesRegex(DwgError,'SOURCE_NOT_FOUND'):merge(base,patch,[{'handle':'AB','instancePath':['missing']}])
 def test_hidden_layers_follow_viewport_visibility(self):
  base={'entities':[{'id':'base','handle':'A','layerId':'L'}],'layers':[{'id':'L'}]}
  self.assertFalse(merge(base,{'entities':[],'layers':[{'id':'L','visible':False}]},[])['entities'][0]['visible'])
 def test_base_binding_is_owner_scoped_and_generation_fenced(self):
  version='a'*32;job='b'*32
  store=SimpleNamespace(db=SimpleNamespace(drawings=Collection({'id':version,'ownerId':'owner','formatForm':'DWG','status':'ready'}),jobs=Collection({'id':job,'ownerId':'owner','sourceVersionId':version,'generation':10,'status':'succeeded'})))
  doc={'baseVersionId':version,'baseJobId':job,'baseGeneration':10}
  self.assertEqual(authorized_base(store,'owner',doc)['id'],version)
  with self.assertRaises(DwgError):authorized_base(store,'another-owner',doc)
  with self.assertRaises(DwgError):authorized_base(store,'owner',{**doc,'baseGeneration':9})

