"""Bounded plot/solid readers and streamed display packet regressions."""
import copy,struct,tempfile,unittest,zipfile
from pathlib import Path
from cad_native.binary import DwgError
from cad_native.acis_display import SAB
from cad_native.dwf_input import W2D,read
from cad_native.geometry import occurrences
from cad_native.large_view import Collector,write_native
from cad_native.view import decode
from test_geometry import scene


class ExtendedReaders(unittest.TestCase):
    def test_relative_w2d_points_visibility_and_native_layers(self):
        payload=(b'(W2D V06.00)(Layer 1 \'Walls\')c\0l'+struct.pack('<4i',10,20,30,-5)
                 +b'v'+b'l'+struct.pack('<4i',1,2,3,4)+b'V(Layer 2 \'Text\')x'+struct.pack('<2i',5,6)+b"'Label'(EndOfDWF)")
        plot=W2D(payload,'page').read()
        self.assertEqual(len(plot.entities),2)
        self.assertEqual(plot.entities[0]['geometry']['vertices'],[[10,20,0],[40,15,0]])
        self.assertEqual(plot.entities[1]['geometry']['insertion'],[49,27,0])
        self.assertEqual(set(plot.layers),{'page/Walls','page/Text'})
        self.assertEqual(plot.entities[0]['style'],{'rgb':0})
        self.assertTrue(all(e['displayOnly'] for e in plot.entities))
        with self.assertRaisesRegex(DwgError,'TRUNCATED'):W2D(b'(W2D V06.00)l','p').read()
        with self.assertRaisesRegex(DwgError,'UNSUPPORTED'):W2D(b'(W2D V06.00)\xff','p').read()

    def test_dwf_resources_not_thumbnails_and_no_path_traversal(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'plot.dwf'
            def package(href,xml=None):
                with zipfile.ZipFile(path,'w') as z:
                    z.writestr('page/descriptor.xml',xml or f'<Page name="Test"><Resource role="2d streaming graphics" href="{href}"/></Page>')
                    z.writestr('page/vector.w2d',b'(W2D V06.00)l'+struct.pack('<4i',0,0,10,20)+b'(EndOfDWF)')
                    z.writestr('thumbnail.png',b'not geometry')
            package('page/vector.w2d');result=read(path)
            self.assertEqual(len(result['entities']),1);self.assertEqual(len(result['source']['sheets']),1)
            package('../vector.w2d')
            with self.assertRaisesRegex(DwgError,'RESOURCE_PATH'):read(path)
            package('', '<!DOCTYPE a [<!ENTITY x "bad">]><Page/>')
            with self.assertRaisesRegex(DwgError,'XML_INVALID'):read(path)
            path.write_bytes(b'broken')
            with self.assertRaisesRegex(DwgError,'INVALID_PACKAGE'):read(path)

    def test_sab_native_sphere_geometry_and_bounded_tokens(self):
        def word(value):return bytes([13,len(value)])+value.encode()
        payload=(b'ACIS BinaryFile'+struct.pack('<4i',700,1,1,0)+word('sphere')+bytes([14,7])+b'surface'
                 +b'\x13'+struct.pack('<3d',10,20,30)+b'\x06'+struct.pack('<d',2)
                 +b'\x14'+struct.pack('<3d',1,0,0)+b'\x14'+struct.pack('<3d',0,1,0)+b'\x11'
                 +bytes([14,3])+b'End'+bytes([14,2])+b'of'+bytes([14,4])+b'ACIS'+word('data'))
        paths,coverage=SAB(payload).edges()
        self.assertEqual(coverage['analyticSphereSurfaces'],1)
        self.assertEqual(len(paths),3);self.assertEqual(paths[0][0],[12,20,30])
        with self.assertRaisesRegex(DwgError,'STRING_LIMIT'):SAB(payload[:35])
        with self.assertRaisesRegex(DwgError,'UNSUPPORTED'):SAB(b'ACIS BinaryFile'+struct.pack('<4i',700,0,0,0)+b'\xff')

    def test_streamed_occurrences_keep_post_append_transform_metadata(self):
        expected,issues=occurrences(scene());actual=[];sink=Collector(lambda e:actual.append(copy.deepcopy(e)))
        _,stream_issues=occurrences(scene(),collector=sink);sink.finish()
        self.assertEqual(actual,expected);self.assertEqual(stream_issues,issues);self.assertEqual(len(sink),len(expected))

    def test_tiled_packet_contains_original_transforms_and_compression_limits(self):
        objects=scene()
        for handle,record in objects.items():record['handle']=handle
        native={'source':{'sha256':'a'*64,'name':'native.dwg'},'objects':list(objects.values()),
                'layers':[{'handle':'7','name':'0'},{'handle':'8','name':'LIGHT'}],'units':{'unit':'drawing-unit'}}
        with tempfile.TemporaryDirectory() as directory:
            manifest=write_native(native,directory,tile_limit=1)
            self.assertEqual(manifest['largeDisplay']['sourceEntities'],1)
            self.assertEqual(len(manifest['largeDisplay']['tiles']),1)
            decoded,_=decode(Path(directory)/'view.cadview')
            self.assertEqual(decoded['profile'],'large-vector-tiles-0.1')
            tile=Path(directory)/manifest['largeDisplay']['tiles'][0]['name'];detail,_=decode(tile)
            self.assertEqual(detail['scene']['entities'][0]['handle'],'30')
            self.assertEqual(detail['scene']['entities'][0]['instancePath'],['20'])
            self.assertEqual(detail['snapData']['entities'],[])
            self.assertFalse(detail['complete'])
            raw=tile.read_bytes();self.assertTrue(raw.startswith(b'CADVIEWZ'))
            tile.write_bytes(raw[:8]+struct.pack('<I',2**30)+raw[12:])
            with self.assertRaises(DwgError):decode(tile)
            # The large route must honour curve tolerance, including inside
            # detail packets, rather than silently replacing the request by 1.
            circle=copy.deepcopy(native)
            leaf=next(o for o in circle['objects'] if o['handle']=='30')
            leaf.update(nativeType='CIRCLE',geometry={'kind':'CIRCLE','center':[0,0,0],'radius':100,'normal':[0,0,1]})
            sizes=[]
            for label,tolerance in (('coarse',2.),('fine',.01)):
                target=Path(directory)/label
                result=write_native(circle,target,tolerance=tolerance)
                packet,_=decode(target/result['largeDisplay']['tiles'][0]['name'])
                sizes.append(sum(o['positions']['length'] for o in packet['objects']))
            self.assertGreater(sizes[1],sizes[0])


if __name__=='__main__':unittest.main()
