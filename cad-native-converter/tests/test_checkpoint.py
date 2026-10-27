import copy
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from cad_native.checkpoint import Checkpoint, digest_file
from cad_native.large_view import write_native
from cad_native.text_layout import layout, display_text
from test_geometry import scene


def native_fixture(count=220):
    db=scene()
    db['2']['entityHandles']=[]
    for i in range(count):
        handle=format(1000+i,'X')
        db[handle]={**db['30'],'handle':handle,'layerHandle':'8',
                    'geometry':{'kind':'LINE','start':[i*10.,0.,0.],'end':[i*10.+5,20.,0.]}}
        db['2']['entityHandles'].append(handle)
    return {'source':{'sha256':'a'*64,'name':'checkpoint-fixture.dwg'},
            'objects':[{**value,'handle':value.get('handle',key)} for key,value in db.items()],
            'layers':[{'handle':'7','name':'0'},{'handle':'8','name':'LIGHT'}],
            'units':{'unit':'mm'},'display':{}}


class CheckpointTests(unittest.TestCase):
    def test_restore_exact_boundary_and_reject_corruption_or_binding(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);binding={'source':'original','generation':1}
            store=Checkpoint(root,binding);path=root/'work/spool';path.parent.mkdir()
            path.write_bytes(b'first');store.capture([path],'compiling',100,200,append=[path])
            with path.open('ab') as f:f.write(b'-second')
            store.capture([path],'compiling',200,200,append=[path])
            with path.open('ab') as f:f.write(b'UNCOMMITTED TAIL')
            Checkpoint(root,binding)
            self.assertEqual(path.read_bytes(),b'first-second')
            with self.assertRaisesRegex(ValueError,'binding'):Checkpoint(root,{'generation':2})
            first=next(iter(store.index['chunks']))
            (root/'.chunks'/first).write_bytes(b'corrupt')
            with self.assertRaisesRegex(ValueError,'checksum'):Checkpoint(root,binding)

    def test_large_compile_resume_skips_committed_batch_and_matches_fresh_packet(self):
        from cad_native import large_view
        with tempfile.TemporaryDirectory() as directory,patch.dict(os.environ,{'CAD_CHECKPOINT_BATCH_ENTITIES':'100'}):
            root=Path(directory);output=root/'output';binding={'source':'a'*64,'generation':1}
            cp=Checkpoint(root,binding)
            original=cp.capture
            def interrupted(*args,**kwargs):
                value=original(*args,**kwargs)
                if value['phase']=='compiling' and value['completed']==100:raise InterruptedError('simulated API kill')
                return value
            cp.capture=interrupted
            with self.assertRaises(InterruptedError):write_native(native_fixture(),output,tile_limit=50,checkpoint=cp)
            restored=Checkpoint(root,binding);calls=[];primitive=large_view.primitive
            def count(entity,tolerance,**kwargs):calls.append(entity['handle']);return primitive(entity,tolerance,**kwargs)
            with patch.object(large_view,'primitive',count):result=write_native(native_fixture(),output,tile_limit=50,checkpoint=restored)
            self.assertEqual(len(calls),120)
            self.assertEqual(result['largeDisplay']['sourceEntities'],220)
            # Same deterministic checkpoint boundaries in the uninterrupted run.
            fresh=root/'fresh';fresh_cp=Checkpoint(fresh,binding)
            write_native(native_fixture(),fresh/'output',tile_limit=50,checkpoint=fresh_cp)
            for path in output.glob('*.cadview'):
                self.assertEqual(digest_file(path),digest_file(fresh/'output'/path.name),path.name)

    def test_completed_tiles_are_reused_after_restart(self):
        from cad_native import large_view
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory);cp=Checkpoint(root,{'generation':1});original=cp.capture
            def interrupted(*args,**kwargs):
                result=original(*args,**kwargs)
                if result['phase']=='writing' and result['completed']==1:raise InterruptedError('simulated tile interruption')
                return result
            cp.capture=interrupted
            with self.assertRaises(InterruptedError):write_native(native_fixture(30),root/'output',tile_limit=5,checkpoint=cp)
            cp=Checkpoint(root,{'generation':1});written=[];writer=large_view.write_view
            def counted(scene,path,**kwargs):written.append(Path(path).name);return writer(scene,path,**kwargs)
            with patch.object(large_view,'write_view',counted):result=write_native(native_fixture(30),root/'output',tile_limit=5,checkpoint=cp)
            self.assertNotIn('tile-0000.cadview',written)
            self.assertEqual(len(written),len(result['largeDisplay']['tiles'])-1)

    def test_inline_text_colors_are_scoped_and_do_not_leak_into_contents(self):
        raw=r'{\C1;RED}{\c65280;GREEN} NORMAL'
        result=layout({'kind':'MTEXT','text':raw,'height':250.})
        chars=[c for line in result['lines'] for c in line]
        self.assertEqual(display_text(result),'REDGREEN NORMAL')
        self.assertTrue(all(c['rgb']==0xff0000 for c in chars[:3]))
        self.assertTrue(all(c['rgb']==0x00ff00 for c in chars[3:8]))
        self.assertTrue(all('rgb' not in c for c in chars[8:]))
        self.assertNotIn('INLINE_TEXT_COLOR_NOT_RENDERED',result['issues'])

    def test_display_text_keeps_logical_paragraphs_not_soft_wraps(self):
        raw=r'{\fArial|b1|i0|c0|p34;SMALL REV TRIANGLE FOR PAPERSPACE}'
        result=layout({'kind':'MTEXT','text':raw,'height':250.,'rectangleWidth':900.})
        self.assertGreater(len(result['lines']),1)
        self.assertEqual(display_text(result),'SMALL REV TRIANGLE FOR PAPERSPACE')
        self.assertEqual(raw,r'{\fArial|b1|i0|c0|p34;SMALL REV TRIANGLE FOR PAPERSPACE}')


if __name__=='__main__':unittest.main()
class GenericCheckpointTests(unittest.TestCase):
    def test_parsed_scene_resume_does_not_read_source_again(self):
        from cad_native.conversion import convert
        from cad_native import dxf
        import hashlib
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);source=root/'input.dxf';root=root/'checkpoint';out=root/'output'
            source.write_text('0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1024\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nWALLS\n10\n0\n20\n0\n30\n0\n11\n10\n21\n20\n31\n0\n0\nENDSEC\n0\nEOF\n')
            sha=hashlib.sha256(source.read_bytes()).hexdigest();request={'sourceVersionId':'a','formatForm':'DXF','formatTo':'SVG'}
            cp=Checkpoint(root,{'sourceSha256':sha})
            first=convert(source,request,out,sha,checkpoint=cp)
            restored=Checkpoint(root,cp.binding)
            with patch.object(dxf,'read',side_effect=AssertionError('A parsed source was read again')):
                second=convert(source,request,out,sha,checkpoint=restored)
            self.assertEqual(first['sourceSha256'],second['sourceSha256'])
            self.assertEqual(first['metrics'],second['metrics'])


