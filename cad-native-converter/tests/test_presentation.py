import math
from pathlib import Path
import tempfile
import unittest
from cad_native.binary import DwgError
from cad_native.conversion import convert,ConversionError
from cad_native.geometry import IDENTITY
from cad_native.polygon import triangulate,area,inside
from cad_native.presentation import pdf,svg,pdf_number
from cad_native.pdf_input import Document,read as read_pdf,simplify
from cad_native.svg_input import read as read_svg,path_points
from cad_native.scene import primitive
from cad_native.view import write_view,read_snapshot


def scene():
    return {'units':{'unit':'mm'},'source':{},'layers':[{'id':'L','name':'Test'}],'entities':[
        {'id':'line','layerId':'L','matrix':list(IDENTITY),'geometry':{'kind':'LINE','start':[0,0,0],'end':[100,50,0]},'style':{'aci':1},'nativeType':'LINE','visible':True},
        {'id':'text','layerId':'L','matrix':list(IDENTITY),'geometry':{'kind':'TEXT','text':'Tiếng Việt 123','height':7.,'insertion':[0,60,0]},'style':{'aci':7},'textStyle':{'fontName':'Arial'},'visible':True}]}


class PresentationTests(unittest.TestCase):
    def test_view_embeds_the_exact_font_used_for_text_metrics(self):
        import base64,hashlib
        with tempfile.TemporaryDirectory() as directory:
            view=write_view(scene(),Path(directory)/'view.cadview')
            fonts={f['sha256']:f for f in view['fonts']}
            self.assertTrue(fonts)
            self.assertFalse(view['fontResourceOmissions'])
            for sha,resource in fonts.items():self.assertEqual(hashlib.sha256(base64.b64decode(resource['data'])).hexdigest(),sha)
            for text in view['texts']:
                for line in text['layout']['lines']:
                    for run in line:self.assertIn(run['fontHash'],fonts)
    def test_pdf_number_syntax_for_rotation_residues(self):
        self.assertEqual(pdf_number(6.123233995736766e-17),'0')
        self.assertEqual(pdf_number(.000000125),'0.000000125')
        self.assertEqual(pdf_number(123456789012.),'123456789012')
    def test_text_center_alignment_and_spacing_factor(self):
        from cad_native.text_layout import layout
        symbols=layout({'kind':'TEXT','text':'%%U360%%D %%P %%C','height':10.})
        self.assertEqual(''.join(c['char'] for line in symbols['lines'] for c in line),'360° ± Ø')
        self.assertIn('TEXT_DECORATION_NOT_RENDERED',symbols['issues'])
        centered=layout({'kind':'TEXT','text':'1-RWB6','height':250.,'horizontalAlign':1,'verticalAlign':2})
        self.assertAlmostEqual(centered['lines'][0][0]['y'],-125.)
        self.assertAlmostEqual(centered['lines'][0][0]['x'],-centered['width']/2)
        mtext=layout({'kind':'MTEXT','text':'line one\\Pline two','height':250.,'lineSpacingStyle':1,'lineSpacingFactor':.888})
        self.assertAlmostEqual(mtext['lineHeight'],370.)
        self.assertAlmostEqual(mtext['lines'][0][0]['y']-mtext['lines'][1][0]['y'],370.)

    def test_pdf_page_fits_content_aspect_ratio(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'wide.pdf';source=scene();source['entities']=source['entities'][:1]
            pdf(source,path);page=Document(path).first_page();box=page['/MediaBox']
            self.assertAlmostEqual((box[2]-40)/(box[3]-40),2.,places=5)

    def test_polygon_hole_and_concavity_area(self):
        outer=[[0,0,0],[10,0,0],[10,10,0],[0,10,0]];hole=[[3,3,0],[7,3,0],[7,7,0],[3,7,0]]
        triangles=triangulate([outer,hole])
        self.assertAlmostEqual(sum(abs(area(t)) for t in triangles),84.)
        self.assertAlmostEqual(sum(abs(area(t)) for t in triangulate([outer,hole],rule='nonzero')),100.)
        self.assertAlmostEqual(sum(abs(area(t)) for t in triangulate([outer,list(reversed(hole))],rule='nonzero')),84.)
        for triangle in triangles:
            centroid=[sum(v[k] for v in triangle)/3 for k in range(3)]
            self.assertFalse(inside(centroid,hole))
        concave=[[0,0,0],[4,0,0],[4,1,0],[1,1,0],[1,4,0],[0,4,0]]
        self.assertAlmostEqual(sum(abs(area(t)) for t in triangulate([concave])),7.)

    def test_svg_reader_real_sample_and_blocked_external_xml(self):
        path=Path(__file__).parent/'fixtures/vector-sample.svg'
        original=path.read_bytes();result=read_svg(path)
        self.assertGreater(len(result['entities']),5)
        self.assertTrue(any(e['geometry']['kind']=='TEXT' for e in result['entities']))
        self.assertEqual(path.read_bytes(),original)
        arc=path_points('M 190 85 A 20 20 0 0 1 210 65')[0]
        self.assertEqual(arc[0],[190.,85.,0.]);self.assertEqual(arc[-1],[210.,65.,0.])
        with tempfile.TemporaryDirectory() as directory:
            attack=Path(directory)/'attack.svg';attack.write_text('<!DOCTYPE svg [<!ENTITY file SYSTEM "file:///private">]><svg/>')
            with self.assertRaises(DwgError):read_svg(attack)

    def test_pdf_export_structure_fonts_and_source_reader(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'output.pdf';details=pdf(scene(),path)
            self.assertGreater(details['embeddedFonts'],0)
            document=Document(path);page=document.first_page()
            self.assertEqual(page['/Type'],'/Page');self.assertEqual(len(page['/MediaBox']),4)
            font_resources=document.resolve(page['/Resources']['/Font'])
            self.assertTrue(font_resources)
            face=document.resolve(next(iter(font_resources.values())))
            cmap=document.stream(face['/ToUnicode']);self.assertIn('ế'.encode('utf-16-be').hex().encode(),cmap)
            # Our own export carries the CAD scene: native entities come back, not plotted paths.
            result=read_pdf(path)
            self.assertEqual(sorted(e['geometry']['kind'] for e in result['entities']),['LINE','TEXT'])
            self.assertEqual(sorted(l['name'] for l in result['layers']),['Test'])
            self.assertTrue(any(i['code']=='PDF_EMBEDDED_CAD_SCENE_RESTORED' for i in result['issues']))
            # Without the embedded scene (another producer's PDF) the vector content is parsed.
            data=path.read_bytes();marker=data.index(b'/CadNativeScene ')
            end=data.index(b' R',marker)+2;plain=Path(directory)/'plain.pdf'
            plain.write_bytes(data[:marker]+b' '*(end-marker)+data[end:])
            result=read_pdf(plain)
            self.assertTrue(any(e['geometry']['kind']=='LINE_SEGMENTS' for e in result['entities']))
            self.assertTrue(any('Tj' in i['code'] for i in result['issues']))
            svg_path=Path(directory)/'output.svg';svg(scene(),svg_path)
            self.assertIn('font/ttf;base64',svg_path.read_text())

    def test_indexed_display_mesh_packet_roundtrip(self):
        entity={'id':'pdf','layerId':'L','matrix':list(IDENTITY),'style':{'rgb':0},'visible':True,
            'displayOnly':True,'packetGeometry':'display-only','geometry':{'kind':'MESH',
                'vertices':[[10,20,0],[13,20,0],[13,24,0],[10,24,0]],'indices':[0,1,2,0,2,3]}}
        source={'layers':[{'id':'L'}],'entities':[entity],'units':{}}
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'view.cadview';m=write_view(source,path)
            self.assertEqual(m['objects'][0]['kind'],'IndexedMesh')
            self.assertIsNone(m['scene']['entities'][0]['geometry'])
            loaded=read_snapshot(path);mesh=primitive(loaded['entities'][0])['displayMesh']
            self.assertEqual(mesh['vertices'],entity['geometry']['vertices'])
            self.assertEqual(mesh['indices'],entity['geometry']['indices'])

    def test_degenerate_bulge_is_zero_length_not_job_failure(self):
        result=primitive({'id':'zero','geometry':{'kind':'LWPOLYLINE','vertices':[[0,0,0],[0,0,0],[3,4,0]],'bulges':[1,0],'closed':False}})
        self.assertEqual(result['length'],5.)

    def test_simplification_keeps_closed_corners(self):
        ring=[[0,0,0],[.001,0,0],[10,0,0],[10,10,0],[0,10,0],[0,0,0]]
        simplified=simplify(ring)
        self.assertEqual(simplified[0],simplified[-1]);self.assertAlmostEqual(abs(area(simplified[:-1])),100.)


if __name__=='__main__':unittest.main()
