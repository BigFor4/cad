import base64,gzip,json,unittest
from pathlib import Path
from cad_native.decode import decode
from cad_native.objects import ObjectFrame
from cad_native.geometry import occurrences,transform
from cad_native.scene import from_drawing,primitive
from cad_native.view import build_view,packet_manifest

def source_fixture():
 with gzip.open(Path(__file__).parent/'fixtures/vinmec-tables.json.gz','rt',encoding='utf-8') as f:return json.load(f)

def native_scene():
 fixture=source_fixture();db={r['handle']:r for r in fixture['objects']}
 for item in fixture['frames']:
  frame=ObjectFrame(base64.b64decode(item['bytes']),0,int(item['handle'],16),{item['classCode']:item['classInfo']},version=item['version'])
  db[item['handle']]=decode(frame,False)
 tables=[item['handle'] for item in fixture['frames']]
 db['FFFFFFF0']={'handle':'FFFFFFF0','nativeType':'BLOCK_HEADER','basePoint':[0,0,0],'entityHandles':tables}
 rows,issues=occurrences(db,root_block='FFFFFFF0',source_id='vinmec')
 report={'source':{'sha256':'vinmec','name':fixture['sourceName']},'objects':list(db.values()),'layers':[r for r in db.values() if r['nativeType']=='LAYER'],'occurrences':rows,'graphIssues':issues,'units':{'unit':'drawing-unit'},'summary':{},'display':{}}
 return from_drawing(report),rows,db

class TableDisplayTests(unittest.TestCase):
 def test_actual_eleven_tables_expand_their_generated_geometry(self):
  scene,rows,db=native_scene();parents=[r for r in rows if r['nativeType']=='ACAD_TABLE']
  self.assertEqual(len(parents),11);self.assertTrue(all(r.get('tableBlockExpanded') for r in parents))
  self.assertTrue(all(db[r['entityHandle']]['decodeStatus']=='partial' for r in parents))
  children=[e for e in scene['entities'] if e['instancePath']]
  self.assertGreater(len(children),1900);self.assertTrue(all(e['displayOnly'] for e in children))
  texts=[e for e in children if (e['geometry'] or {}).get('text')]
  self.assertTrue(any('DANH MỤC THIẾT BỊ' in e['geometry']['text'] for e in texts))
  self.assertTrue(any('Schneider' in e['geometry']['text'] for e in texts))
  header=next(e for e in texts if e['instancePath']==['B52BFA0'])
  self.assertAlmostEqual(header['matrix'][3],29554.321552846657)
  self.assertAlmostEqual(header['matrix'][7],67830.10284414538)
  self.assertTrue(all(primitive(e,static_snaps=False)['status']!='unsupported' for e in texts))
 def test_vector_packet_drops_character_objects_without_losing_edit_text(self):
  from cad_native.view import packet_manifest
  item={'layout':{'lines':[[{'char':'A'}]],'plainText':'A','inkBounds':[0,0,1,1]},'vectorRows':[], 'preparedParts':[{'text':'A','layout':{'lines':[[{'char':'A'}]],'plainText':'A'}}]}
  result=packet_manifest({'texts':[item,{'layout':{'lines':[['legacy']]}}]})
  self.assertNotIn('lines',result['texts'][0]['layout']);self.assertEqual(result['texts'][0]['preparedParts'][0]['text'],'A')
  self.assertIn('lines',item['layout']);self.assertIn('lines',result['texts'][1]['layout'])
 def test_static_snaps_can_be_skipped_without_changing_native_display(self):
  e={'id':'line','geometry':{'kind':'LINE','start':[0,0,0],'end':[4,3,0]},'matrix':[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],'decodeStatus':'decoded','nativeType':'LINE','style':{}}
  full=primitive(e,static_snaps=True);lean=primitive(e,static_snaps=False)
  self.assertEqual(full['paths'],lean['paths']);self.assertEqual(full['fills'],lean['fills']);self.assertEqual(full['snapPoints'],[]);self.assertEqual(lean['snapPoints'],[]);self.assertEqual(lean['segments'],[])
if __name__=='__main__':unittest.main()
