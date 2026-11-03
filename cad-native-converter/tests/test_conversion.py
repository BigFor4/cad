import json
import math
from pathlib import Path
import tempfile
import unittest
from cad_native.conversion import convert, preflight, ConversionError
from cad_native.geometry import IDENTITY
from cad_native.scene import primitive, analyze
from cad_native.text_layout import layout, font
from cad_native.view import read_snapshot, write_view, strict_json
from cad_native import dxf


def sample():
    return {'schemaVersion':'cad-scene-0.2','source':{'format':'THREEJSVIEW'},'units':{'unit':'mm','status':'declared'},
            'layers':[{'id':'L','name':'Measured'},{'id':'E','name':'Empty'}],
            'entities':[{'id':'line','handle':'1','layerId':'L','matrix':list(IDENTITY),'geometry':{'kind':'LINE','start':[0,0,0],'end':[3,4,0]},'style':{'aci':1},'decodeStatus':'decoded','nativeType':'LINE','visible':True}], 'issues':[]}


class ConversionTests(unittest.TestCase):
    def test_latest_fields_and_no_fallback(self):
        base={'sourceVersionId':'a','formatForm':'DWG','formatTo':'SVG'}
        self.assertTrue(preflight(base)['ready'])
        for patch in ({'targetFormat':'PDF'}, {'formatTo':['SVG','DXF']},{'formatTo':'all'},{'formatForm':'dwg'}):
            with self.assertRaises(ConversionError):preflight({**base,**patch})
        for to in ('DWF','DWFx'):
            with self.assertRaises(ConversionError) as e:preflight({**base,'formatTo':to})
            self.assertEqual(e.exception.code,'UNSUPPORTED_CONVERSION')
        self.assertEqual(preflight({**base,'formatTo':'DWG'})['profile'],'native-dwg-source-copy-v1')
        self.assertEqual(preflight({**base,'formatForm':'THREEJSVIEW','formatTo':'DWG'})['profile'],'ac1032-edited-scene-geometry-v1')
        with self.assertRaises(ConversionError):preflight({**base,'mode':'strict-native'})

    def test_native_arc_midpoint_and_nonuniform_measure(self):
        e={'id':'arc','geometry':{'kind':'ARC','center':[0,0,0],'radius':2,'startAngle':0.,'endAngle':math.pi},'matrix':list(IDENTITY)}
        p=primitive(e,.01)
        self.assertEqual(p['snapPoints'],[])
        self.assertEqual(p['segments'],[])
        self.assertEqual(len(p['frames']),1)  # Curve parameters remain necessary for DXF export.
        self.assertAlmostEqual(p['length'],2*math.pi)
        e['matrix'][0]=2
        p=primitive(e,.01)
        self.assertEqual(p['method'],'numerical')
        self.assertAlmostEqual(p['length'],9.6884482205,places=7)

    def test_layer_metrics_empty_and_unsupported(self):
        scene=sample();_,m,_=analyze(scene)
        self.assertEqual(m['layers'][0]['totalLength3d'],5)
        self.assertEqual(m['layers'][1]['totalLength3d'],0)
        scene['entities'].append({**scene['entities'][0],'id':'unknown','geometry':None,'decodeStatus':'unsupported'})
        _,m,_=analyze(scene)
        self.assertIsNone(m['layers'][0]['totalLength3d'])
        self.assertEqual(m['layers'][0]['totalMeasuredLength3d'],5)

    def test_closed_ellipse_decimal_roundoff_does_not_become_tiny_arc(self):
        scene=sample();e=scene['entities'][0]
        e['geometry']={'kind':'ELLIPSE','center':[0,0,0],'majorAxis':[0,2,0],
            'normal':[0,0,1],'ratio':.5,'startParameter':4.71238898038469,'endParameter':10.99557428756428}
        expected=primitive(e)['length'];self.assertGreater(expected,9.)
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'ellipse.dxf';dxf.write(scene,p)
            result=primitive(dxf.read(p)['entities'][0])
            self.assertAlmostEqual(result['length'],expected,places=10)

    def test_snapshot_range_transform_and_overlay(self):
        snapshot={'schemaVersion':'threejsview-snapshot-v1','layers':[{'id':'L','name':'A'}],
            'coordinates':{'viewToWcs':list(IDENTITY)},'objects':[
                {'id':'line','kind':'LineSegments','layerId':'L','matrix':[1,0,0,0,0,1,0,0,0,0,1,0,10,20,0,1],
                 'positions':[99,99,0,98,98,0,0,0,0,3,4,0],'drawRange':{'start':2,'count':2}},
                {'id':'helper','role':'gizmo'}]}
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'snapshot.json';p.write_text(json.dumps(snapshot))
            scene=read_snapshot(p);self.assertEqual(len(scene['entities']),1)
            result=primitive(scene['entities'][0]);self.assertEqual(result['paths'][0],[[10,20,0],[13,24,0]])
            snapshot['objects'][0]['drawRange']['count']=3;p.write_text(json.dumps(snapshot))
            with self.assertRaises(Exception):read_snapshot(p)

    def test_view_packet_roundtrip_and_one_target(self):
        with tempfile.TemporaryDirectory() as directory:
            directory=Path(directory);source=directory/'source.cadview';write_view(sample(),source)
            scene=read_snapshot(source);self.assertEqual(scene['entities'][0]['geometry']['end'],[3,4,0])
            out=directory/'out';request={'sourceVersionId':'a','formatForm':'THREEJSVIEW','formatTo':'DXF'}
            report=convert(source,request,out)
            self.assertEqual(set(p.name for p in out.iterdir()),{'output.dxf','metrics.json','report.json'})
            self.assertFalse(report['complete'])
            decoded=dxf.read(out/'output.dxf');self.assertEqual(len(decoded['layers']),3)
            self.assertAlmostEqual(next(layer for layer in analyze(decoded)[1]['layers'] if layer['name']=='Measured')['totalMeasuredLength3d'],5)
            request['formatForm']='DWG'
            with self.assertRaises(ConversionError):convert(source,request,directory/'invalid')

    def test_text_inline_font_wrap(self):
        if font('Arial',True)[0] is None:self.skipTest('System font unavailable')
        value=layout({'kind':'MTEXT','text':r'{\fArial|b1|i0;SMALL REV TRIANGLE FOR PAPERSPACE}',
                      'height':1000.,'rectangleWidth':14782.291918549454,'lineSpacingFactor':1.})
        self.assertEqual([''.join(c['char'] for c in line) for line in value['lines']],['SMALL REV','TRIANGLE FOR','PAPERSPACE'])
        self.assertTrue(all(c['bold'] for line in value['lines'] for c in line))
        one=layout({'kind':'MTEXT','text':'AA BB','height':1.,'rectangleWidth':0})
        self.assertEqual(len(one['lines']),1)

    def test_text_native_arial_ink_width(self):
        face, family, _ = font('Arial', True)
        if face is None or family != 'Arial':
            self.skipTest('Native Arial extents fixture requires actual Microsoft Arial; Liberation is a substitute')
        value=layout({'kind':'MTEXT','text':r'{\fArial|b1|i0;SMALL REV TRIANGLE FOR PAPERSPACE}',
                      'height':1000.,'rectangleWidth':14782.291918549454,'lineSpacingFactor':1.})
        # Independent Arial ink-extents baseline is not valid for substitute fonts.
        self.assertLess(abs(value['inkWidth']-10439.290586630288),1.)

    def test_strict_json_duplicate_and_nonfinite(self):
        for data in (b'{"a":1,"a":2}',b'{"a":NaN}'):
            with self.assertRaises(Exception):strict_json(data)


if __name__=='__main__':unittest.main()
