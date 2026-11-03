"""Internal binary checks; these do not prove independent CAD interoperability."""
import unittest
from cad_native.binary import DwgError
from cad_native.dwg_writer import encode_entity_record,build_object_sections,encode_handle_map,prepare_scene_records,prepare_snapshot_records
from cad_native.objects import ObjectFrame,handle_map
from cad_native.decode import decode


class MemorySections:
    def __init__(self,sections):self.sections=sections
    def read(self,name):return self.sections[name]
    def check(self,context,actual,expected):
        if actual!=expected:raise AssertionError(context)


class WriterRecords(unittest.TestCase):
    def test_effective_block_colors_and_true_color_method(self):
        geometry={'kind':'LINE','start':[0.,0.,0.],'end':[10.,0.,0.]}
        for style,aci in (({'aci':256,'resolvedAci':7},7),({'aci':0,'resolvedAci':3},3)):
            record=encode_entity_record(geometry,256,16,32,style)
            result=decode(ObjectFrame(record,0,256,{}))
            self.assertEqual(result['style']['aci'],aci)
        record=encode_entity_record(geometry,256,16,32,{'resolvedRgb':0x12ABEF})
        frame=ObjectFrame(record,0,256,{})
        r=frame.bits;r.bs();r.read(1);r.read(2);r.bl();r.read(1);r.read(1)
        self.assertTrue(r.bs()&0x8000)
        self.assertEqual(r.bl()&0xFFFFFFFF,0xC212ABEF)

    def test_patterned_line_export_preserves_gaps_and_inline_text(self):
        from cad_native.geometry import IDENTITY
        scene={'display':{'linetypeScale':1},'linetypes':[{'id':'source:LT','name':'TELEPHONE','dashes':[
            {'length':4},{'length':-2,'text':'T','flags':1,'offset':[0,0],'scale':1,'fontName':'arial.ttf'}]}],
            'entities':[{'id':'wire','sourceId':'source','layerId':'0','matrix':list(IDENTITY),
                'geometry':{'kind':'LINE','start':[0,0,0],'end':[12,0,0]},
                'style':{'aci':256,'resolvedAci':4,'resolvedLinetypeHandle':'LT'}}]}
        plan=prepare_scene_records(scene,16,{'0':32},{'wire':48})
        entities=[decode(ObjectFrame(record,0,handle,{})) for handle,record in plan['records']]
        lines=[e['geometry'] for e in entities if e['geometry']['kind']=='LINE']
        self.assertEqual([(g['start'][0],g['end'][0]) for g in lines],[(0.,4.),(6.,10.)])
        self.assertEqual([e['geometry']['text'] for e in entities if e['geometry']['kind']=='TEXT'],['T','T'])
        self.assertTrue(all(e['style']['aci']==4 for e in entities))

    def test_text_unicode_style_and_owner(self):
        geometry={'kind':'TEXT','text':'Tiếng Việt Ø G1','insertion':[12.,34.,0.],
                  'height':2.5,'horizontalAlign':1,'verticalAlign':2}
        record=encode_entity_record(geometry,256,16,32,{'rgb':0x1199EE,'transparency':0x02000080},48)
        sections=build_object_sections([(256,record)])
        mapped=handle_map(MemorySections(sections))
        frame=ObjectFrame(sections['AcDb:AcDbObjects'],mapped[256],256,{})
        entity=decode(frame)
        self.assertEqual(entity['geometry']['text'],geometry['text'])
        self.assertEqual(entity['geometry']['insertion'],geometry['insertion'])
        self.assertEqual(entity['ownerHandle'],'10')
        self.assertEqual(entity['layerHandle'],'20')
        self.assertEqual(entity['styleHandle'],'30')
        self.assertEqual(entity['style']['rgb'],0x1199EE)
        self.assertEqual(entity['remainingDataBits'],0)

    def test_handle_map_multiple_pages_reset_deltas(self):
        entries=[(i*256,4+i*1000) for i in range(1,2000)]
        section=encode_handle_map(entries)
        self.assertEqual(handle_map(MemorySections({'AcDb:Handles':section})),dict(entries))

    def test_line_and_circle(self):
        for geometry in ({'kind':'LINE','start':[1.,2.,3.],'end':[4.,5.,6.]},
                         {'kind':'CIRCLE','center':[1.,2.,0.],'radius':3.}):
            data=encode_entity_record(geometry,256,16,32)
            entity=decode(ObjectFrame(data,0,256,{}))
            self.assertEqual(entity['geometry']['kind'],geometry['kind'])
            self.assertEqual(entity['remainingDataBits'],0)
            for key,value in geometry.items():self.assertEqual(entity['geometry'][key],value)

    def test_unsupported_rejected(self):
        with self.assertRaises(DwgError):encode_entity_record({'kind':'HATCH'},256,16,32)

    def test_mtext_background_and_formatting(self):
        geometry={'kind':'MTEXT','text':r'{\fArial;Nội dung \C1;G1}\PĐã sửa',
                  'insertion':[12.,34.,0.],'height':2.5,'rectangleWidth':30.,'attachment':3,
                  'lineSpacingFactor':1.25,'backgroundFlags':1,'backgroundScale':1.5,
                  'backgroundColor':{'rgb':0x334455},'backgroundTransparency':0x02000080}
        data=encode_entity_record(geometry,256,16,32,style_handle=48)
        entity=decode(ObjectFrame(data,0,256,{}))
        for key in ('text','insertion','height','attachment','lineSpacingFactor','backgroundFlags','backgroundTransparency'):
            self.assertEqual(entity['geometry'][key],geometry[key])
        self.assertEqual(entity['geometry']['backgroundColor']['rgb'],0x334455)
        self.assertEqual(entity['remainingDataBits'],0)

    def test_edited_snapshot_transform_reaches_records(self):
        import tempfile,json
        from pathlib import Path
        # A rotated/scaled/translated text like a snapshot after dragging a grip.
        matrix=[0.,-2.,0.,100.,2.,0.,0.,200.,0.,0.,2.,0.,0.,0.,0.,1.]
        entity={'id':'edited','layerId':'notes','matrix':matrix,'visible':True,
                'style':{'rgb':0x12ABEF},'geometry':{'kind':'MTEXT','text':'Sau khi sửa Ø',
                'insertion':[3.,4.,0.],'height':2.,'rectangleWidth':20.,'attachment':2}}
        manifest={'schemaVersion':'threejsview-snapshot-v1','layers':[{'id':'notes','name':'Notes'}],
                  'entities':[entity],'objects':[]}
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'snapshot.json';path.write_text(json.dumps(manifest),encoding='utf8')
            plan=prepare_snapshot_records(path,16,{'notes':32},{'edited':48})
        handle,data=plan['records'][0];result=decode(ObjectFrame(data,0,handle,{}))
        g=result['geometry']
        self.assertEqual(g['insertion'],[92.,206.,0.])
        self.assertEqual(g['xAxis'],[0.,1.,0.])
        self.assertEqual(g['height'],4.)
        self.assertEqual(g['rectangleWidth'],40.)
        self.assertEqual(g['text'],'Sau khi sửa Ø')
        self.assertEqual(result['style']['rgb'],0x12ABEF)
        self.assertFalse(plan['report']['standaloneDwg'])

    def test_nonuniform_circle_becomes_exact_ellipse(self):
        entity={'id':'curve','layerId':'0','matrix':[2,0,0,10,0,3,0,20,0,0,1,0,0,0,0,1],
                'geometry':{'kind':'CIRCLE','center':[0,0,0],'radius':4}}
        plan=prepare_scene_records({'entities':[entity]},16,{'0':32},{})
        handle,data=plan['records'][0];g=decode(ObjectFrame(data,0,handle,{}))['geometry']
        self.assertEqual(g['center'],[10.,20.,0.])
        self.assertAlmostEqual(g['ratio'],2/3)
        self.assertAlmostEqual(sum(v*v for v in g['majorAxis']),144.)
        import math
        self.assertEqual(g['startParameter'],0.)
        self.assertEqual(g['endParameter'],2*math.pi)

    def test_records_without_display_are_reported_not_written(self):
        entities=[{'id':'custom','layerId':'0','nativeType':'CUSTOM','geometry':{'kind':'UNSUPPORTED_CUSTOM_ENTITY'}},
                  {'id':'insert','layerId':'0','nativeType':'INSERT','geometry':{'kind':'INSERT','insertion':[0,0,0]}},
                  {'id':'partial','layerId':'0','nativeType':'MULTILEADER','decodeStatus':'partial','geometry':None},
                  {'id':'line','layerId':'0','geometry':{'kind':'LINE','start':[0,0,0],'end':[1,0,0]}}]
        plan=prepare_scene_records({'entities':entities},16,{'0':32},{})
        self.assertEqual([m['entityId'] for m in plan['entityMap']],['line'])
        issues={i['code']:i for i in plan['report']['issues']}
        self.assertEqual(issues['DWG_CONTAINER_EXPANDED']['counts'],{'INSERT':1})
        self.assertEqual(issues['DWG_ENTITY_OMITTED_NO_DISPLAY']['counts'],{'CUSTOM':1,'MULTILEADER':1})

    def test_bylayer_ink_and_byblock_weight_survive_block_expansion(self):
        layers=[{'id':'L','name':'L','color':{'aci':0,'rgb':12,'colorMethod':195}}]
        style={'aci':256,'resolvedAci':12,'lineweightCode':30,'resolvedLineweightMm':.35}
        entity={'id':'member','layerId':'L','style':style,'geometry':{'kind':'LINE','start':[0,0,0],'end':[1,0,0]}}
        recolored={**entity,'id':'other','style':{**style,'resolvedAci':3}}
        plan=prepare_scene_records({'layers':layers,'entities':[entity,recolored]},16,{'L':32},{})
        first,second=[decode(ObjectFrame(data,0,handle,{})) for handle,data in plan['records']]
        self.assertEqual(first['style']['aci'],256)
        self.assertEqual(first['style']['lineweightCode'],9)
        self.assertEqual(second['style']['aci'],3)

    def test_layer_keeps_source_lineweight_and_plot_flag(self):
        from cad_native.dwg_database import Database
        db=Database();db.layer(5,2,'Pen',{'aci':7},3,0,lineweight=9,plot=False);db.layer(6,2,'Bad',{'aci':7},3,0,lineweight=29)
        for handle,expected in ((5,{'plot':False,'lineweightCode':9}),(6,{'plot':True,'lineweightCode':31})):
            flags=decode(ObjectFrame(db.records[handle],0,handle,{}))['flags']
            self.assertEqual({k:flags[k] for k in expected},expected)

    def test_standalone_database_contains_edited_model_space(self):
        import tempfile
        from pathlib import Path
        from cad_native.dwg_writer import write
        from cad_native.reader import read_drawing
        from cad_native.geometry import IDENTITY
        scene={'schemaVersion':'cad-scene-0.2','source':{'format':'THREEJSVIEW'},'units':{'unit':'mm'},
               'layers':[{'id':'0','name':'0'}],'entities':[{'id':'edited','layerId':'0',
               'matrix':list(IDENTITY),'geometry':{'kind':'TEXT','text':'Đã sửa G1 Ø',
               'height':4.,'insertion':[12.,34.,0.]},'style':{'rgb':0x12ABEF}}]}
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'edited.dwg';report=write(scene,path)
            self.assertEqual(path.read_bytes()[:6],b'AC1032')
            drawing=read_drawing(path)
        text=next(e for e in drawing['objects'] if e['nativeType']=='TEXT')
        self.assertEqual(text['geometry']['text'],'Đã sửa G1 Ø')
        self.assertEqual(text['style']['rgb'],0x12ABEF)
        self.assertEqual(len(drawing['occurrences']),1)
        self.assertTrue(report['standaloneDwg'])
        self.assertFalse(report['independentCadVerified'])

    def test_conversion_route_writes_dwg_from_edited_snapshot(self):
        import tempfile,json
        from pathlib import Path
        from cad_native.conversion import convert,preflight,ConversionError
        request={'sourceVersionId':'snapshot','formatForm':'THREEJSVIEW','formatTo':'DWG',
                 'targetOptions':{'profile':'ac1032-edited-scene-geometry-v1','version':'AC1032'}}
        self.assertTrue(preflight(request)['ready'])
        with self.assertRaises(ConversionError):preflight({**request,'mode':'strict-native'})
        manifest={'schemaVersion':'threejsview-snapshot-v1','layers':[{'id':'0','name':'0'}],
                  'entities':[{'id':'edited','layerId':'0','geometry':{'kind':'MTEXT','text':'Updated snapshot',
                   'height':2.,'rectangleWidth':30.,'insertion':[0.,0.,0.]}}],'objects':[]}
        with tempfile.TemporaryDirectory() as folder:
            path=Path(folder)/'snapshot.json';path.write_text(json.dumps(manifest),encoding='utf8')
            report=convert(path,request,Path(folder)/'output')
            self.assertEqual(report['artifact'],'output.dwg')
            self.assertTrue(report['export']['viewportEditsIncluded'])
            self.assertEqual((Path(folder)/'output/output.dwg').read_bytes()[:6],b'AC1032')
