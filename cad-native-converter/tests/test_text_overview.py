import json
from pathlib import Path
import tempfile
import struct
import unittest
from cad_native.text_overview import TextOverview, read_manifest
from cad_native.view import build_view, packet_manifest, write_view
from cad_native.geometry import multiply, transform, translate


class PersistentTextTests(unittest.TestCase):
    def test_real_native_text_shares_glyphs_and_rebuilds_stored_layout(self):
        scene = json.loads((Path(__file__).parent / 'fixtures/ecs-native-text.json').read_text(encoding='utf8'))
        original, _ = build_view(scene)
        builder = TextOverview(original['coordinates']['origin'], scene['layers'], scene['source'])
        # Existing stored packets omit character layout, unlike a fresh build.
        for item in packet_manifest(original)['texts']: builder.add(item)
        count = builder.characters
        glyphs = len(builder.prototypes)
        for item in original['texts']: builder.add(item)
        self.assertEqual(builder.characters, count * 2)
        self.assertEqual(len(builder.prototypes), glyphs)
        self.assertGreater(count, glyphs)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'text.cadview'
            builder.write(path)
            with path.open('rb') as stream: result = read_manifest(stream)
        self.assertTrue(result['textOverview']['alwaysVisible'])
        self.assertEqual(sum(item['count'] for item in result['textInstances']), count * 2)
        for item in result['textInstances']:
            self.assertEqual(item['matrices']['length'], item['count'] * 16)
            self.assertEqual(item['colors']['length'], item['count'] * 3)

    def test_geometry_tiles_omit_repeated_glyphs_but_keep_recovery_sources(self):
        scene=json.loads((Path(__file__).parent/'fixtures/ecs-native-text.json').read_text(encoding='utf8'))
        original,_=build_view(scene)
        fresh=TextOverview(original['coordinates']['origin'],scene['layers'],scene['source'])
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'tile.cadview'
            result=write_view(scene,path,compressed=True,static_snaps=False,lettering=fresh)
            with path.open('rb') as stream: stored=read_manifest(stream)
        self.assertEqual(stored['texts'],[])
        self.assertEqual(stored['fonts'],[])
        self.assertTrue(stored['textSources'])
        restored=TextOverview(fresh.origin,scene['layers'],scene['source'])
        for item in stored['textSources']: restored.add(item)
        self.assertEqual(fresh.characters,restored.characters)
        self.assertEqual(fresh.groups,restored.groups)

    def test_shared_letters_keep_the_original_vector_world_bounds(self):
        scene=json.loads((Path(__file__).parent/'fixtures/ecs-native-text.json').read_text(encoding='utf8'))
        source,parts=build_view(scene)
        raw=b''.join(parts); expected=[]; actual=[]
        builder=TextOverview(source['coordinates']['origin'],scene['layers'],scene['source'])
        for item in source['texts']:
            builder.add(item)
            for row in item['vectorRows']:
                descriptor=row['positions'];points=struct.unpack_from('<'+'f'*descriptor['length'],raw,descriptor['offset'])
                matrix=multiply(item['matrix'],translate([*row['origin'],0]))
                for i in range(0,len(points),3):
                    world=transform(matrix,points[i:i+3])
                    expected.append([world[k]-builder.origin[k] for k in range(3)])
        for (prototype,_),(matrices,_) in builder.groups.items():
            points=builder.prototypes[prototype]
            for start in range(0,len(matrices),16):
                matrix=[matrices[start+c*4+r] for r in range(4) for c in range(4)]
                for i in range(0,len(points),3):actual.append(transform(matrix,points[i:i+3]))
        for axis in range(3):
            # Instance matrices use GPU float32, whose ULP grows with distance.
            tolerance=max(.002,max(abs(p[axis]) for p in expected)*2**-23)
            self.assertAlmostEqual(min(p[axis] for p in actual),min(p[axis] for p in expected),delta=tolerance)
            self.assertAlmostEqual(max(p[axis] for p in actual),max(p[axis] for p in expected),delta=tolerance)


if __name__ == '__main__': unittest.main()
