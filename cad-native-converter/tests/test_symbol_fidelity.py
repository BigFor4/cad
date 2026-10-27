import json,math,unittest
from pathlib import Path
from cad_native.text_layout import layout
from cad_native.scene import bulge_frame,frame_path
from cad_native.stroke import arc_ribbon
from cad_native.geometry import IDENTITY
from cad_native.polygon import area
class SymbolFidelityTests(unittest.TestCase):
 def test_actual_legend_wraps_like_oda_and_keeps_long_words(self):
  scene=json.loads((Path(__file__).parent/'fixtures/ecs-legend.json').read_text(encoding='utf-8'))
  expected={'202504E':['AUTOMATIC POWER','FACTOR CORRECTION','STAND ALONE UNIT 69kVAr','(5x12.5kVAr) (1x6.5kVAr)','1:2:2 SWITCHING'],'2025053':['INDUCTANCE','BLOCKING','CHOKE'],'2025055':['CAPACITOR','BANK']}
  for handle,rows in expected.items():
   e=next(e for e in scene['entities'] if e['handle']==handle);result=layout(e['geometry'],e.get('textStyle',{}));self.assertEqual([''.join(c['char'] for c in row) for row in result['lines']],rows)
   if e['geometry']['attachment']==6:self.assertAlmostEqual(result['lines'][0][0]['x'],-e['geometry']['rectangleWidth'])
 def test_phase_diameter_glyph_is_available(self):
  result=layout({'kind':'MTEXT','text':'3%%c','height':10},{'fontName':'Arial'});self.assertEqual(result['plainText'],'3\u00d8');self.assertNotIn('MISSING_GLYPH',result['issues'])
 def test_wide_semicircle_has_no_radial_gaps(self):
  frame=bulge_frame([0,0,0],[60,0,0],1,IDENTITY);quads=arc_ribbon(frame,60,60,128)
  self.assertTrue(all(q[1]==frame['center'] and q[2]==frame['center'] for q in quads));self.assertAlmostEqual(sum(abs(area(q)) for q in quads),math.pi*60**2/2,delta=2)
  self.assertTrue(all(abs(math.dist(q[0],frame['center'])-60)<1e-9 for q in quads))
 def test_circle_minimum_resolution(self):
  self.assertGreaterEqual(len(frame_path({'center':[0,0,0],'axisX':[1,0,0],'axisY':[0,1,0],'start':0,'sweep':2*math.pi},1)),257)
if __name__=='__main__':unittest.main()
