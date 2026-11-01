import base64,json,struct,unittest
from pathlib import Path
from cad_native.binary import crc16
from cad_native.objects import ObjectFrame
from cad_native.decode import decode
from cad_native.wipeout import bind,boundary
from cad_native.scene import primitive


def native_frame(row):
    raw=base64.b64decode(row['data'])
    record=struct.pack('<H',len(raw))+raw
    record+=struct.pack('<H',crc16(record))
    return ObjectFrame(record,0,int(row['handle'],16),{row['typeCode']:row['classInfo']},version=row['version'])


class WipeoutBoundaryTests(unittest.TestCase):
    def test_real_note_box_recovers_bottom_edge_and_respects_native_frame_flag(self):
        rows=json.loads((Path(__file__).parent/'fixtures/vinmec-wipeout-frames.json').read_text())
        records=[decode(native_frame(row),False) for row in rows]
        objects={r['handle']:r for r in records}
        self.assertEqual(objects['101679B']['decodeStatus'],'decoded')
        self.assertEqual(objects['101679B']['frame'],1)
        bind(objects)
        g=objects['B52D09A']['geometry'];points=boundary(g)
        self.assertAlmostEqual(points[0][0],20492.365622485253)
        self.assertAlmostEqual(points[0][1],66301.20190342052)
        self.assertAlmostEqual(points[1][0],20963.290647800386)
        self.assertAlmostEqual(points[1][1],points[0][1])
        entity={**objects['B52D09A'],'id':'note'}
        paths=primitive(entity,static_snaps=False)['paths']
        self.assertEqual(len(paths[0]),5)
        self.assertEqual(paths[0][0],paths[0][-1])
        objects['101679B']['frame']=0;bind(objects)
        self.assertFalse(primitive(entity,static_snaps=False)['paths'])

