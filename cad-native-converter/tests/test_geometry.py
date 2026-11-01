import math
import unittest
from cad_native.binary import DwgError
from cad_native.geometry import IDENTITY,insert_matrix,multiply,ocs,occurrences,transform,translate


def scene():
    return {
        '1':{'nativeType':'BLOCK_CONTROL','modelSpaceHandle':'2'},
        '2':{'nativeType':'BLOCK_HEADER','handle':'2','entityHandles':['20'],'basePoint':[0,0,0]},
        '7':{'nativeType':'LAYER','name':'0','flags':{},'color':{}},
        '8':{'nativeType':'LAYER','name':'LIGHT','flags':{},'color':{}},
        '10':{'nativeType':'BLOCK_HEADER','handle':'10','basePoint':[10,20,0],'entityHandles':['30']},
        '20':{'nativeType':'INSERT','handle':'20','layerHandle':'8','blockHandle':'10','decodeStatus':'decoded','geometry':{'kind':'INSERT','normal':[0,0,1],'insertion':[100,200,0],'rotation':math.pi/2,'scale':[2,3,1]}},
        '30':{'nativeType':'LINE','handle':'30','layerHandle':'7','decodeStatus':'decoded','geometry':{'kind':'LINE','start':[10,20,0],'end':[11,22,0],'coordinateSpace':'WCS'}}
    }


class GeometryTests(unittest.TestCase):
    def test_model_space_attribute_definition_shows_tag_but_block_uses_default(self):
        from cad_native.scene import occurrence_geometry
        database=scene()
        definition={'handle':'31','nativeType':'ATTDEF','layerHandle':'7','tag':'G1',
                    'attributeFlags':0,'decodeStatus':'decoded',
                    'geometry':{'kind':'ATTDEF','text':'text','insertion':[0,0,0]}}
        database['31']=definition
        database['2']['entityHandles'].append('31')
        database['10']['entityHandles'].append('31')
        entries,_=occurrences(database)
        standalone=next(e for e in entries if e['entityHandle']=='31' and not e['instancePath'])
        inserted=next(e for e in entries if e['entityHandle']=='31' and e['instancePath'])
        self.assertTrue(standalone['visible'])
        self.assertEqual(occurrence_geometry(definition,standalone)['text'],'G1')
        self.assertEqual(definition['geometry']['text'],'text')
        self.assertFalse(inserted['visible'])
        definition['attributeFlags']=2
        entries,_=occurrences(database)
        inserted=next(e for e in entries if e['entityHandle']=='31' and e['instancePath'])
        self.assertTrue(inserted['visible'])
        self.assertEqual(occurrence_geometry(definition,inserted)['text'],'text')
        standalone=next(e for e in entries if e['entityHandle']=='31' and not e['instancePath'])
        self.assertEqual(occurrence_geometry(definition,standalone)['text'],'text')

    def assertPoint(self,actual,expected):
        for x,y in zip(actual,expected):self.assertAlmostEqual(x,y,places=9)

    def test_insert_basepoint_rotation_nonuniform_scale(self):
        g=scene()['20']['geometry']
        self.assertPoint(transform(insert_matrix(g,[10,20,0]),[11,22,0]),[94,202,0])

    def test_nested_matrices_order(self):
        g=scene()['20']['geometry'];child=insert_matrix(g,[10,20,0])
        self.assertPoint(transform(multiply(translate([50,-25,3]),child),[11,22,0]),[144,177,3])

    def test_ocs_negative_normal_and_invalid(self):
        self.assertPoint(transform(ocs([0,0,-2]),[2,3,4]),[-2,3,-4])
        with self.assertRaises(DwgError):ocs([0,0,0])

    def test_instance_path_and_layer_zero_inheritance(self):
        rows,issues=occurrences(scene())
        self.assertFalse(issues)
        insert=next(v for v in rows if v['nativeType']=='INSERT')
        self.assertPoint(insert['worldInsertion'],[100,200,0])
        self.assertPoint(transform(insert['worldMatrix'],[11,22,0]),[94,202,0])
        line=next(r for r in rows if r['nativeType']=='LINE')
        self.assertEqual(line['instancePath'],['20'])
        self.assertEqual(line['effectiveLayerHandle'],'8')
        self.assertPoint(line['worldStart'],[100,200,0])
        self.assertPoint(line['worldEnd'],[94,202,0])
        self.assertAlmostEqual(line['length3d'],math.sqrt(40))

    def test_draw_order_table_changes_paint_order(self):
        data=scene();data['2']['entityHandles']=['30','31'];data['2']['extensionDictionaryHandle']='40'
        data['31']={**data['30'],'handle':'31'}
        data['40']={'nativeType':'DICTIONARY','entries':[{'name':'ACAD_SORTENTS','handle':'50'}]}
        data['50']={'nativeType':'SORTENTSTABLE','decodeStatus':'decoded','blockHandle':'2','entries':[{'entityHandle':'30','sortHandle':'31'},{'entityHandle':'31','sortHandle':'30'}]}
        rows,issues=occurrences(data)
        self.assertEqual([r['entityHandle'] for r in rows],['31','30'])

    def test_cycle_is_reported(self):
        data=scene();data['10']['entityHandles']=['20']
        rows,issues=occurrences(data)
        self.assertTrue(any(v['code']=='BLOCK_RECURSION' for v in issues))

    def test_xref_keeps_source_namespace_and_transform(self):
        data=scene();data['10'].update(isXref=True,xrefPath='child.dwg')
        child={'1':{'nativeType':'BLOCK_CONTROL','modelSpaceHandle':'2'},'2':{'nativeType':'BLOCK_HEADER','handle':'2','entityHandles':['30']},'7':data['7'],'30':data['30']}
        external={'drawings':{'child':child},'bindings':{('main','10'):'child'}}
        rows,issues=occurrences(data,external=external)
        self.assertFalse(issues)
        line=next(v for v in rows if v['nativeType']=='LINE')
        self.assertEqual(line['sourceSha256'],'child')
        self.assertPoint(line['worldEnd'],[94,202,0])


if __name__=='__main__':unittest.main()
