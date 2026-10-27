import json
from pathlib import Path
import unittest
from cad_native.view import build_view
from cad_native.text_layout import layout,display_text

class NativeTextCompilationTests(unittest.TestCase):
 def setUp(self):self.scene=json.loads((Path(__file__).parent/'fixtures/ecs-text-cables.json').read_text())
 def test_real_three_column_note_preserves_rows_and_compiles_editable_children(self):
  entity=next(e for e in self.scene['entities'] if e['handle']=='18C7D')
  original=json.dumps(entity['geometry'],sort_keys=True)
  manifest,_=build_view(self.scene)
  note=next(t for t in manifest['texts'] if t['entityId']==entity['id'])
  self.assertEqual(note['layout']['columnCount'],3)
  self.assertNotIn('TEXT_COLUMNS_NOT_RENDERED',note['textIssues'])
  parts=note['preparedParts'];self.assertGreater(len(parts),20)
  self.assertEqual({c['column'] for p in parts for c in p['layout']['lines'][0]},{0,1,2})
  for part in parts:
   self.assertNotIn(chr(12),part['geometry']['text'])
   self.assertEqual(display_text(layout(part['geometry'])),part['displayText'])
   self.assertEqual(len(part['layout']['lines']),1)
  self.assertEqual(json.dumps(entity['geometry'],sort_keys=True),original)
 def test_wide_cables_keep_dashes_width_and_all_complex_linetype_letters(self):
  manifest,_=build_view(self.scene)
  self.assertEqual({t['displayText'] for t in manifest['texts'] if t.get('decoration')},{'T','P','C','LV','ELV','HV','U','EX'})
  ids={e['id'] for e in self.scene['entities'] if e['geometry'].get('constantWidth')}
  for entity_id in ids:
   self.assertTrue(any(o['entityId']==entity_id and o['kind']=='Triangles' for o in manifest['objects']))
   self.assertGreater(sum(t['entityId']==entity_id and bool(t.get('decoration')) for t in manifest['texts']),2)

 def test_glyph_holes_concave_letters_and_vietnamese_are_vector_fills(self):
  from cad_native.text_layout import font
  from cad_native.text_vectors import glyph_points,flatten,glyph_mesh
  from cad_native.polygon import area
  face,_,_=font('Arial')
  for char in 'HTOB84ệ🙂':
   rings=[flatten(list(ring),face.units/1024) for ring in glyph_points(face,face.glyph(ord(char)))];triangles,contours=glyph_mesh(face,char)
   expected=abs(sum(area(ring) for ring in rings));actual=sum(abs(area(tri)) for tri in triangles)
   self.assertAlmostEqual(actual,expected,delta=max(1e-5,expected*1e-8))
   self.assertTrue(contours);self.assertTrue(triangles)
