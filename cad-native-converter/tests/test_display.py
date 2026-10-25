"""Display regressions, including bounded fragments from the live ECS drawing."""
import json
import math
from pathlib import Path
import struct
import tempfile
import unittest

from cad_native.binary import DwgError
from cad_native.geometry import IDENTITY, occurrences
from cad_native.hatch_render import render
from cad_native.linetype import stroke
from cad_native.proxy_display import read as read_proxy
from cad_native.scene import analyze
from cad_native.view import write_view, read_snapshot


FIXTURE = json.loads((Path(__file__).parent/'fixtures/ecs-display.json').read_text())


def hatch(solid=False):
    def ring(vertices):
        return {'kind':'polyline','vertices':[[x,y,0] for x,y in vertices],'bulges':[],'flags':2}
    return {'kind':'HATCH','solid':solid,'elevation':0.,'hatchStyle':0,
        'paths':[ring([(0,0),(10,0),(10,10),(0,10)]),ring([(3,3),(7,3),(7,7),(3,7)])],
        'patternLines':[{'angle':0.,'base':[0,0],'offset':[0,1],'dashes':[]}]}


class DisplayTests(unittest.TestCase):
    def test_hatch_pattern_clips_hole_and_preserves_transform(self):
        matrix=list(IDENTITY);matrix[0]=-2;matrix[3]=20
        paths,fills=render(hatch(),matrix,.01)
        self.assertFalse(fills)
        middle=[p for p in paths if p[0][1]==5]
        self.assertEqual(middle,[[[20.,5.,0.],[14.,5.,0.]],[[6.,5.,0.],[0.,5.,0.]]])
        self.assertTrue(all(0<=p[0]<=20 for path in paths for p in path))

    def test_solid_hatch_area_excludes_island(self):
        paths,fills=render(hatch(True),IDENTITY,.01)
        self.assertFalse(paths)
        area=sum(abs(sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(poly,poly[1:]+poly[:1])))/2 for poly in fills)
        self.assertAlmostEqual(area,84.)
        with self.assertRaisesRegex(DwgError,'GRADIENT'):
            render({**hatch(),'gradient':True},IDENTITY,.01)
        tiny=hatch();tiny['patternLines'][0]['offset']=[0,.000001]
        with self.assertRaisesRegex(DwgError,'LIMIT'):render(tiny,IDENTITY,.01)

    def test_ecs_hatch_and_complex_cable_pattern(self):
        paths,_=render(FIXTURE['hatch']['geometry'],IDENTITY,1.)
        self.assertGreater(len(paths),5)
        pattern=FIXTURE['linetype']
        for dash in pattern['dashes']:dash.setdefault('fontName','Arial')
        paths,texts=stroke([[[0.,0.,0.],[10000.,0.,0.]]],pattern,FIXTURE['display']['linetypeScale'])
        self.assertGreater(len(paths),2)
        self.assertGreater(len(texts),2)
        self.assertTrue(all(t['text']=='T' for t in texts))
        self.assertTrue(all(math.isclose(t['insertion'][1],texts[0]['insertion'][1]) for t in texts))
        # Native dash positions use LTSCALE=100, rather than screen pixels.
        self.assertAlmostEqual(math.dist(*paths[0]),abs(pattern['dashes'][0]['length'])*100.)

    def test_ecs_proxy_is_display_only_and_rejects_unknown_commands(self):
        data=bytes.fromhex(FIXTURE['proxy']['rawHex'])
        result=read_proxy(data)
        self.assertEqual(result['status'],'cached-display-only')
        self.assertTrue(any(p['geometry']['kind']=='MESH' for p in result['parts']))
        invalid=struct.pack('<IIII',16,1,8,99999)
        with self.assertRaisesRegex(DwgError,'COMMAND_UNSUPPORTED'):read_proxy(invalid)
        with self.assertRaises(DwgError):read_proxy(data[:-1])

    def test_display_geometry_has_no_metric_or_synthetic_snaps(self):
        scene={'units':{},'layers':[{'id':'L'}],'entities':[{'id':'proxy','layerId':'L',
            'geometry':{'kind':'LINE','start':[0,0,0],'end':[3,4,0]},'displayOnly':True}]}
        _,metrics,snaps=analyze(scene)
        self.assertEqual(metrics['layers'][0]['totalMeasuredLength3d'],0.)
        self.assertFalse(snaps['entities'])

    def test_hatch_packet_batches_segments_and_roundtrips(self):
        scene={'units':{},'layers':[{'id':'L'}],'entities':[{'id':'H','layerId':'L','matrix':list(IDENTITY),
            'geometry':hatch(),'style':{},'nativeType':'HATCH'}]}
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'view.cadview'
            packet=write_view(scene,path,.01)
            self.assertEqual(len(packet['objects']),1)
            self.assertEqual(packet['objects'][0]['kind'],'LineSegments')
            self.assertEqual(read_snapshot(path)['entities'][0]['geometry']['kind'],'HATCH')

    def test_unsupported_parent_can_coexist_with_cached_display(self):
        scene={'units':{},'layers':[{'id':'L'}],'entities':[{'id':'M','layerId':'L',
            'matrix':list(IDENTITY),'geometry':None,'nativeType':'MULTILEADER','decodeStatus':'unsupported'}]}
        with tempfile.TemporaryDirectory() as directory:
            packet=write_view(scene,Path(directory)/'view.cadview')
        self.assertEqual(packet['displayCoverage']['nativeUnsupportedTypes'],{'MULTILEADER':1})

    def test_byblock_colour_does_not_overwrite_entity_linetype_scale(self):
        data={
            '1':{'nativeType':'BLOCK_CONTROL','modelSpaceHandle':'2'},
            '2':{'nativeType':'BLOCK_HEADER','handle':'2','entityHandles':['20'],'basePoint':[0,0,0]},
            '7':{'nativeType':'LAYER','handle':'7','name':'0','flags':{},'color':{},'linetypeHandle':'A'},
            '10':{'nativeType':'BLOCK_HEADER','handle':'10','basePoint':[0,0,0],'entityHandles':['30']},
            '20':{'nativeType':'INSERT','handle':'20','layerHandle':'7','blockHandle':'10','decodeStatus':'decoded','style':{'aci':1,'linetypeScale':5},
                'geometry':{'kind':'INSERT','blockHandle':'10','normal':[0,0,1],'rotation':0.,'insertion':[0,0,0],'scale':[1,1,1]}},
            '30':{'nativeType':'LINE','handle':'30','layerHandle':'7','decodeStatus':'decoded','style':{'aci':0,'linetypeScale':2},
                'geometry':{'kind':'LINE','start':[0,0,0],'end':[1,0,0]}}}
        rows,_=occurrences(data)
        line=next(v for v in rows if v['entityHandle']=='30')
        self.assertEqual(line['style']['linetypeScale'],2)
        self.assertEqual(line['style']['resolvedAci'],1)


if __name__=='__main__':unittest.main()
