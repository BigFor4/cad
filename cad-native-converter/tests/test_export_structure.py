"""Export structure round trips: blocks, linetypes, groups, header units and embedded scenes.

These are self-reader checks of the writers' structure; AutoCAD comparisons stay QA work.
"""
import math
import tempfile
import unittest
from pathlib import Path

from cad_native.geometry import IDENTITY, insert_matrix
from cad_native.reader import read_drawing
from cad_native.scene import from_drawing

SOURCE = 'source'


def drawing_scene():
    door = {'insertion': [50., 20., 0.], 'scale': [2., 2., 1.], 'rotation': math.pi / 2, 'normal': [0., 0., 1.]}
    world = list(insert_matrix(door, [0., 0., 0.]))
    plain = {'aci': 256, 'resolvedAci': 7, 'linetypeMode': 0}
    entities = [
        {'id': 'dashed', 'handle': 'A1', 'sourceId': SOURCE, 'layerId': SOURCE + ':L1', 'matrix': list(IDENTITY),
         'geometry': {'kind': 'LINE', 'start': [0., 0., 0.], 'end': [30., 0., 0.]},
         'style': {**plain, 'resolvedLinetypeHandle': 'D'}},
        {'id': 'cable', 'handle': 'A2', 'sourceId': SOURCE, 'layerId': SOURCE + ':L2', 'matrix': list(IDENTITY),
         'geometry': {'kind': 'LWPOLYLINE', 'vertices': [[0., 10., 0.], [80., 10., 0.]], 'bulges': [0., 0.], 'widths': [],
                      'constantWidth': 1.5, 'closed': False, 'thickness': .05},
         'style': {**plain, 'linetypeMode': 3, 'linetypeHandle': 'T', 'resolvedLinetypeHandle': 'T'}},
        {'id': 'arc', 'handle': 'A3', 'sourceId': SOURCE, 'layerId': SOURCE + ':L2', 'matrix': list(IDENTITY),
         'geometry': {'kind': 'ARC', 'center': [5., 5., 0.], 'radius': 3., 'startAngle': 0., 'endAngle': math.pi / 2},
         'style': dict(plain)},
        {'id': 'solid', 'handle': 'A4', 'sourceId': SOURCE, 'layerId': SOURCE + ':L2', 'matrix': list(IDENTITY),
         'geometry': {'kind': 'SOLID', 'vertices': [[0., 0., 0.], [4., 0., 0.], [0., 3., 0.], [4., 3., 0.]], 'normal': [0., 0., 1.]},
         'style': dict(plain)},
        {'id': 'door', 'handle': '1A0', 'sourceId': SOURCE, 'layerId': SOURCE + ':L2', 'matrix': world, 'instancePath': [],
         'geometry': {'kind': 'INSERT', **door}, 'blockName': 'Door', 'basePoint': [0., 0., 0.], 'blockInsertUnits': 4,
         'style': dict(plain)},
    ]
    for index, (a, b) in enumerate((([0., 0., 0.], [1., 0., 0.]), ([1., 0., 0.], [1., 2., 0.]))):
        entities.append({'id': f'door-{index}', 'handle': f'B{index}', 'sourceId': SOURCE, 'layerId': SOURCE + ':L2',
                         'instancePath': ['1A0'], 'matrix': world, 'geometry': {'kind': 'LINE', 'start': a, 'end': b},
                         'style': dict(plain)})
    for index in range(2):
        entities.append({'id': f'grouped-{index}', 'handle': f'C{index}', 'sourceId': SOURCE, 'layerId': SOURCE + ':L2',
                         'matrix': list(IDENTITY), 'groupIds': ['group:1'], 'style': dict(plain),
                         'geometry': {'kind': 'LINE', 'start': [0., 40. + index, 0.], 'end': [9., 40. + index, 0.]}})
    return {'schemaVersion': 'cad-scene-0.2', 'source': {'format': 'THREEJSVIEW'},
            'units': {'unit': 'drawing-unit', 'insertUnits': 6},
            'display': {'linetypeScale': 2., 'numberFormat': {'linearUnits': 2, 'linearPrecision': 2, 'angularUnits': 0, 'angularPrecision': 0}},
            'linetypes': [
                {'id': SOURCE + ':D', 'name': 'DASHED', 'dashes': [{'length': 5., 'flags': 0}, {'length': -2., 'flags': 0}]},
                {'id': SOURCE + ':T', 'name': 'TELECOM', 'dashes': [
                    {'length': 12.7, 'flags': 0},
                    {'length': -5.08, 'flags': 2, 'text': 'T', 'offset': [-2.54, -1.27], 'scale': 2.54, 'rotation': 0., 'fontName': 'arial.ttf'},
                    {'length': -2., 'flags': 0}]}],
            'layers': [{'id': SOURCE + ':L1', 'name': 'Dashed layer', 'linetypeHandle': 'D', 'color': {'aci': 3}},
                       {'id': SOURCE + ':L2', 'name': 'Other', 'color': {'aci': 1}},
                       {'id': SOURCE + ':L3', 'name': '*LayerNameForDynamicConstraint', 'color': {'aci': 7}}],
            'groups': [{'id': 'group:1', 'name': 'My group'}], 'entities': entities}


class DwgExportStructure(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from cad_native.dwg_writer import write
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'out.dwg'
            cls.report = write(drawing_scene(), path)
            cls.drawing = read_drawing(path, compact=True)
        cls.scene = from_drawing(cls.drawing)
        cls.objects = {o['handle']: o for o in cls.drawing['objects']}

    def entity(self, kind, **match):
        return [e for e in self.scene['entities'] if (e.get('geometry') or {}).get('kind') == kind and all(e.get(k) == v for k, v in match.items())]

    def test_linetypes_stay_ltype_records(self):
        ltypes = {o['name']: o for o in self.drawing['objects'] if o['nativeType'] == 'LTYPE'}
        self.assertEqual([d['length'] for d in ltypes['DASHED']['dashes']], [5., -2.])
        text = ltypes['TELECOM']['dashes'][1]
        self.assertEqual((text['text'], text['flags'], text['scale']), ('T', 2, 2.54))
        self.assertEqual(self.objects[text['styleHandle']]['fontName'], 'arial.ttf')
        layer = next(l for l in self.drawing['layers'] if l['name'] == 'Dashed layer')
        self.assertEqual(self.objects[layer['linetypeHandle']]['name'], 'DASHED')
        dashed = self.entity('LINE', instancePath=[])
        self.assertTrue(any(e['style']['linetypeMode'] == 0 and e['style']['resolvedLinetypeHandle'] == layer['linetypeHandle'] for e in dashed))
        cable = self.entity('LWPOLYLINE')
        self.assertEqual(len(cable), 1, 'a text linetype keeps the wide polyline whole')
        self.assertEqual(self.objects[cable[0]['style']['linetypeHandle']]['name'], 'TELECOM')
        self.assertEqual((cable[0]['geometry']['constantWidth'], cable[0]['geometry']['thickness']), (1.5, .05))
        self.assertEqual(self.drawing['display']['linetypeScale'], 2.)

    def test_native_curves_and_quads(self):
        self.assertEqual(len(self.entity('ARC')), 1)
        self.assertFalse(self.entity('ELLIPSE'))
        solid = self.entity('SOLID')
        self.assertEqual(len(solid), 1)
        self.assertEqual([v[:2] for v in solid[0]['geometry']['vertices']], [[0., 0.], [4., 0.], [0., 3.], [4., 3.]])

    def test_block_reference_and_units(self):
        inserts = self.entity('INSERT')
        self.assertEqual(len(inserts), 1)
        self.assertEqual((inserts[0]['blockName'], inserts[0]['blockInsertUnits']), ('Door', 4))
        members = [e for e in self.scene['entities'] if e.get('instancePath') == [inserts[0]['handle']]]
        self.assertEqual(len(members), 2)
        self.assertEqual(self.drawing['units']['insertUnits'], 6)
        self.assertEqual(self.drawing['display']['numberFormat']['linearPrecision'], 2)
        self.assertFalse(any(l['name'].startswith('*') for l in self.drawing['layers']), 'unused system layers are not written')

    def test_groups_round_trip(self):
        self.assertEqual([g['name'] for g in self.scene['groups']], ['My group'])
        grouped = [e for e in self.scene['entities'] if e.get('groupIds')]
        self.assertEqual(len(grouped), 2)
        group = next(o for o in self.drawing['objects'] if o['nativeType'] == 'GROUP')
        self.assertEqual(len(group['memberHandles']), 2)
        for handle in group['memberHandles']:
            self.assertIn(group['handle'], self.objects[handle]['reactorHandles'])


class DxfExportStructure(unittest.TestCase):
    def test_groups_and_text_spaces_round_trip(self):
        from cad_native import dxf
        text = 'x' * 249 + ' Swiss Condensed'
        scene = {'units': {'unit': 'mm'}, 'layers': [{'id': 'L', 'name': 'L'}], 'groups': [{'id': 'g', 'name': 'Two lines'}],
                 'entities': [{'id': f'l{i}', 'layerId': 'L', 'matrix': list(IDENTITY), 'groupIds': ['g'], 'style': {'aci': 1}, 'visible': True,
                               'geometry': {'kind': 'LINE', 'start': [0., i, 0.], 'end': [5., i, 0.]}} for i in range(2)]
                 + [{'id': 'm', 'layerId': 'L', 'matrix': list(IDENTITY), 'style': {'aci': 7}, 'visible': True, 'textStyle': {'fontName': 'Arial'},
                     'geometry': {'kind': 'MTEXT', 'text': text, 'height': 2., 'insertion': [0., 9., 0.], 'rectangleWidth': 0.}}]}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'out.dxf'
            dxf.write(scene, path)
            back = dxf.read(path)
        self.assertEqual([g['name'] for g in back['groups']], ['Two lines'])
        self.assertEqual(sum(1 for e in back['entities'] if e.get('groupIds')), 2)
        self.assertEqual(next(e for e in back['entities'] if e['nativeType'] == 'MTEXT')['geometry']['text'], text)


class EmbeddedSceneExports(unittest.TestCase):
    def test_svg_and_pdf_restore_layers_blocks_and_groups(self):
        from cad_native.presentation import pdf, svg
        from cad_native.svg_input import read as read_svg
        from cad_native.pdf_input import read as read_pdf
        scene = drawing_scene()
        scene['entities'] = [e for e in scene['entities'] if e['geometry']['kind'] != 'LWPOLYLINE']
        with tempfile.TemporaryDirectory() as folder:
            for writer, reader, name in ((svg, read_svg, 'out.svg'), (pdf, read_pdf, 'out.pdf')):
                path = Path(folder) / name
                writer(scene, path)
                back = reader(path)
                self.assertEqual(sorted(l['name'] for l in back['layers'] if any(e['layerId'] == l['id'] for e in back['entities'])),
                                 ['Dashed layer', 'Other'], name)
                self.assertEqual([g['name'] for g in back['groups']], ['My group'], name)
                self.assertEqual(sum(1 for e in back['entities'] if e.get('instancePath') == ['1A0']), 2, name)
                self.assertEqual([e['blockName'] for e in back['entities'] if e['geometry']['kind'] == 'INSERT'], ['Door'], name)


if __name__ == '__main__':
    unittest.main()
