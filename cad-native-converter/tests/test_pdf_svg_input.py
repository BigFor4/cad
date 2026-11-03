"""Synthetic PDF/SVG fixtures: geometry, colour, stroke, fill-rule, text and structure fidelity."""
import math,tempfile,unittest,zlib
from pathlib import Path
from cad_native.binary import DwgError
from cad_native.geometry import IDENTITY,transform
from cad_native.pdf_input import read as read_pdf,fill_triangles,fill_area
from cad_native.svg_input import read as read_svg,path_points,subpaths
from cad_native.scene import primitive
from cad_native.view import write_view


def pdf_bytes(content,page_extra=b'',resources=b'',objects=(),xref_stream=False,contents=None):
    """Hand-written single-page PDF. objects are extra bodies numbered from 5."""
    streams=contents if contents is not None else [content]
    content_refs=b' '.join(f'{(6 if xref_stream else 5)+len(objects)+i} 0 R'.encode() for i in range(len(streams)))
    page=b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] '+page_extra+b' /Resources << '+resources+b' >> /Contents ['+content_refs+b'] >>'
    bodies=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',page,b'<< >>',*objects]
    bodies+=[b'<< /Length '+str(len(s)).encode()+b' >>\nstream\n'+s+b'\nendstream' for s in streams]
    data=bytearray(b'%PDF-1.5\n');offsets=[]
    if xref_stream:
        # Objects 1-4 live in a Flate object stream; the xref is a predictor-encoded stream.
        packed=bodies[:4];header=b' '.join(f'{i+1} {sum(len(b)+1 for b in packed[:i])}'.encode() for i in range(4))+b' '
        body=b'\n'.join(packed)+b'\n';objstm=zlib.compress(header+body)
        loose=[b'<< /Type /ObjStm /N 4 /First '+str(len(header)).encode()+b' /Filter /FlateDecode /Length '+str(len(objstm)).encode()+b' >>\nstream\n'+objstm+b'\nendstream',*bodies[4:]]
        numbers=list(range(5,5+len(loose)))
        for number,body in zip(numbers,loose):offsets.append(len(data));data.extend(f'{number} 0 obj\n'.encode()+body+b'\nendobj\n')
        rows=[bytes([0,0,0,0])]+[bytes([2,0,5,i]) for i in range(4)]+[bytes([1])+o.to_bytes(2,'big')+b'\0' for o in offsets]
        xref_number=5+len(loose);xref_offset=len(data);rows.append(bytes([1])+xref_offset.to_bytes(2,'big')+b'\0')
        encoded=b'';prior=bytes(4)
        for row in rows:encoded+=b'\x02'+bytes((a-b)&255 for a,b in zip(row,prior));prior=row
        raw=zlib.compress(encoded)
        data.extend(f'{xref_number} 0 obj\n<< /Type /XRef /Size {xref_number+1} /W [1 2 1] /Root 1 0 R /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 4 >> /Length {len(raw)} >>\nstream\n'.encode()+raw+b'\nendstream\nendobj\n')
        data.extend(f'startxref\n{xref_offset}\n%%EOF'.encode());return bytes(data)
    for i,body in enumerate(bodies,1):offsets.append(len(data));data.extend(f'{i} 0 obj\n'.encode()+body+b'\nendobj\n')
    start=len(data);data.extend(f'xref\n0 {len(bodies)+1}\n0000000000 65535 f \n'.encode())
    for offset in offsets:data.extend(f'{offset:010} 00000 n \n'.encode())
    data.extend(f'trailer\n<< /Size {len(bodies)+1} /Root 1 0 R >>\nstartxref\n{start}\n%%EOF'.encode());return bytes(data)


class PdfInput(unittest.TestCase):
    def read(self,*args,**kwargs):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'t.pdf';path.write_bytes(pdf_bytes(*args,**kwargs));return read_pdf(path)
    def kinds(self,scene,kind):return [e for e in scene['entities'] if e['geometry']['kind']==kind]
    def codes(self,scene):return {i['code'] for i in scene['issues']}

    def test_ctm_nesting_curves_and_closed_rectangle(self):
        scene=self.read(b'q 2 0 0 2 10 5 cm q 1 0 0 1 5 0 cm 0 0 m 10 0 l S Q 0 0 m 0 0 10 10 20 0 c S Q 1 0 0 1 3 3 cm 0 0 10 10 re S')
        lines=self.kinds(scene,'LINE_SEGMENTS')
        points=[tuple(round(v,6) for v in p[:2]) for e in lines for p in e['geometry']['vertices']]
        self.assertIn((20.,5.),points);self.assertIn((40.,5.),points)  # inner q: 2*(0+5)+10, 2*(10+5)+10
        self.assertIn((50.,5.),points)  # curve end 2*20+10, Q restored the outer state afterwards
        pairs={(tuple(a[:2]),tuple(b[:2])) for e in lines for a,b in zip(e['geometry']['vertices'][::2],e['geometry']['vertices'][1::2])}
        self.assertIn(((3.,13.),(3.,3.)),pairs)  # re is closed: its fourth side is stroked

    def test_page_rotation_cropbox_and_userunit(self):
        scene=self.read(b'0 0 1 RG 20 10 m 30 10 l S',page_extra=b'/CropBox [10 0 110 100] /Rotate 90 /UserUnit 2')
        vertices=self.kinds(scene,'LINE_SEGMENTS')[0]['geometry']['vertices']
        # crop origin (10,0); rotate 90 clockwise: x'=y, y'=w-(x-x0); then UserUnit 2.
        self.assertEqual([tuple(v[:2]) for v in vertices],[(20.,180.),(20.,160.)])
        self.assertEqual(scene['source']['page']['size'],[200.,200.])
        self.assertEqual(self.kinds(scene,'LINE_SEGMENTS')[0]['style']['rgb'],0x0000ff)

    def test_fill_then_stroke_order_hairline_and_nonuniform_width(self):
        scene=self.read(b'1 0 0 rg 0 0 1 RG 0 w 10 10 20 20 re B 2 0 0 8 0 0 cm 3 w 0 1 m 5 1 l S')
        kinds=[e['geometry']['kind'] for e in scene['entities']]
        self.assertEqual(kinds,['MESH','LINE_SEGMENTS','LINE_SEGMENTS'])
        hairline,wide=scene['entities'][1]['style'],scene['entities'][2]['style']
        self.assertNotIn('strokeWidth',hairline);self.assertEqual(hairline['lineweightMm'],0.)
        self.assertAlmostEqual(wide['strokeWidth'],12.)  # 3 * sqrt(|2*8|)
        self.assertAlmostEqual(wide['lineweightMm'],12*25.4/72,places=5)

    def test_colour_spaces_extgstate_and_alpha(self):
        objects=[b'<< /CA 0.5 /ca 0 /LW 2 /LC 1 /LJ 2 /D [[4 2] 0] >>',
                 b'[/Separation /Spot /DeviceCMYK << /FunctionType 2 /Domain [0 1] /C0 [0 0 0 0] /C1 [0 1 1 0] /N 1 >>]',
                 b'[/Indexed /DeviceRGB 1 <FF000000FF00>]',b'<< /N 3 /Length 0 >>\nstream\n\nendstream']
        resources=b'/ExtGState << /G 5 0 R >> /ColorSpace << /S 6 0 R /I 7 0 R /ICC [/ICCBased 8 0 R] >>'
        content=(b'0 0 0 1 k 0 0 5 5 re f /S cs 1 scn 10 0 5 5 re f /I cs 1 sc 20 0 5 5 re f /ICC cs 0 0 1 scn 30 0 5 5 re f '
                 b'q /G gs 1 0 0 RG 40 0 5 5 re f 40 10 m 60 10 l S Q 0.5 g 50 0 5 5 re f')
        scene=self.read(content,resources=resources,objects=objects)
        fills=[e['style']['rgb'] for e in self.kinds(scene,'MESH')]
        self.assertEqual(fills,[0x000000,0xff0000,0x00ff00,0x0000ff,0x808080])  # ca=0 fill skipped
        stroke=self.kinds(scene,'LINE_SEGMENTS')[0]
        self.assertEqual(stroke['style']['opacity'],.5);self.assertEqual(stroke['style']['linecap'],'round');self.assertEqual(stroke['style']['linejoin'],'bevel')
        self.assertEqual(len(stroke['geometry']['vertices']),8)  # dash 4/2 along 20 units: 4 dashes

    def test_form_xobject_matrix_bbox_clip_and_image_omission(self):
        form=b'<< /Type /XObject /Subtype /Form /BBox [0 0 10 10] /Matrix [1 0 0 1 100 50] /Length 15 >>\nstream\n-5 5 m 20 5 l S\nendstream'
        image=b'<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceGray /Length 1 >>\nstream\n\0\nendstream'
        scene=self.read(b'/F Do /Im Do',resources=b'/XObject << /F 5 0 R /Im 6 0 R >>',objects=[form,image])
        vertices=[tuple(v[:2]) for v in self.kinds(scene,'LINE_SEGMENTS')[0]['geometry']['vertices']]
        self.assertEqual(vertices,[(100.,55.),(110.,55.)])
        self.assertIn('PDF_IMAGE_OMITTED',self.codes(scene))

    def test_fill_rules_and_triangle_meshes(self):
        outer=[(0,0),(10,0),(10,10),(0,10)];inner=[(2,2),(8,2),(8,8),(2,8)]
        self.assertAlmostEqual(fill_area([outer,inner],'nonzero'),100.)
        self.assertAlmostEqual(fill_area([outer,inner],'evenodd'),64.)
        self.assertAlmostEqual(fill_area([outer,inner[::-1]],'nonzero'),64.)
        star=[(0,0),(10,6),(-2,6),(8,0),(4,10)]  # self-intersecting pentagram
        self.assertGreater(fill_area([star],'nonzero'),fill_area([star],'evenodd'))
        def area(triangles):return sum(abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2 for a,b,c in zip(triangles[::3],triangles[1::3],triangles[2::3]))
        self.assertAlmostEqual(area(fill_triangles([outer,inner],'evenodd')),64.)
        self.assertAlmostEqual(area(fill_triangles([star],'nonzero')),fill_area([star],'nonzero'))
        # A mesh exported as triangles with mixed winding and a collinear sliver stays whole.
        mesh=[[(0,0),(4,0),(4,4)],[(0,0),(0,4),(4,4)],[(4,0),(8,0),(6,0)]]
        self.assertAlmostEqual(area(fill_triangles(mesh,'nonzero')),16.)
        scene=self.read(b'0 0 m 10 0 l 10 10 l 0 10 l h 2 2 m 8 2 l 8 8 l 2 8 l h f* << /MCID 0 >> pop 20 0 m 30 0 l 30 10 l 20 10 l h 22 2 m 28 2 l 28 8 l 22 8 l h f')
        meshes=self.kinds(scene,'MESH');self.assertEqual(len(meshes),1)
        g=meshes[0]['geometry'];v=g['vertices'];tris=[tuple(v[i][:2]) for i in g['indices']]
        left=[t for t in zip(tris[::3],tris[1::3],tris[2::3]) if max(p[0] for p in t)<=10];right=[t for t in zip(tris[::3],tris[1::3],tris[2::3]) if min(p[0] for p in t)>=20]
        self.assertAlmostEqual(area([p for t in left for p in t]),64.)  # f*: hole kept
        self.assertAlmostEqual(fill_area([list(t) for t in right],'nonzero'),100.)  # f: same-winding union

    def test_xref_stream_object_stream_predictor_and_split_content(self):
        scene=self.read(None,xref_stream=True,contents=[b'1 0 0 RG 0 0 m',b'50 0 l S'])
        line=self.kinds(scene,'LINE_SEGMENTS')[0]
        self.assertEqual([tuple(p[:2]) for p in line['geometry']['vertices']],[(0.,0.),(50.,0.)]);self.assertEqual(line['style']['rgb'],0xff0000)

    def test_inline_image_is_skipped_and_parsing_continues(self):
        scene=self.read(b'q BI /W 2 /H 1 /BPC 8 /CS /G ID \x28\x29 EI Q 0 0 m 5 5 l S')
        self.assertIn('PDF_INLINE_IMAGE_OMITTED',self.codes(scene));self.assertEqual(len(self.kinds(scene,'LINE_SEGMENTS')),1)

    def test_rectangular_clip_and_paper_backdrop(self):
        scene=self.read(b'1 1 1 rg 0 0 200 100 re f q 10 10 20 20 re W n 0 20 m 100 20 l S Q 0 50 m 100 50 l S')
        self.assertIn('PDF_PAPER_BACKDROP_HIDDEN',self.codes(scene))
        first=self.kinds(scene,'LINE_SEGMENTS')[0]['geometry']['vertices'][:4]
        self.assertEqual([tuple(p[:2]) for p in first],[(10.,20.),(30.,20.),(0.,50.),(100.,50.)])

    def test_text_placement_unicode_and_invisible_mode(self):
        cmap=b'/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <00> <FF> endcodespacerange 2 beginbfchar <41> <0110> <42> <00E2> endbfchar endcmap end'
        font=b'<< /Type /Font /Subtype /TrueType /BaseFont /ABCDEF+Arial-BoldMT /FirstChar 65 /LastChar 66 /Widths [600 500] /ToUnicode 6 0 R >>'
        objects=[font,b'<< /Length '+str(len(cmap)).encode()+b' >>\nstream\n'+cmap+b'\nendstream']
        scene=self.read(b'BT /F1 10 Tf 2 0 0 2 20 30 Tm [(A) -1000 (B)] TJ 3 Tr (AB) Tj ET',resources=b'/Font << /F1 5 0 R >>',objects=objects)
        texts=self.kinds(scene,'TEXT');self.assertEqual(len(texts),1)
        g=texts[0]['geometry'];self.assertEqual(g['text'],'Đ â')
        self.assertEqual(transform(texts[0]['matrix'],g['insertion']),[20.,30.,0.])
        # 6 (A) + 10 (TJ -1000) + 5 (B) text units, scaled by Tm 2 -> fit to 42 page points.
        self.assertEqual(g['horizontalAlign'],5);self.assertAlmostEqual(transform(texts[0]['matrix'],g['alignmentPoint'])[0],62.)
        self.assertTrue(any('Tj' in c or 'TJ' in c for c in self.codes(scene)))
        with tempfile.TemporaryDirectory() as tmp:write_view(scene,Path(tmp)/'v.cadview')

    def test_optional_content_names_and_default_off_state(self):
        objects=[b'<< /Type /OCG /Name <FEFF004C0061007900650072> >>',b'<< /Type /OCG /Name (Hidden\\051) >>']
        catalog=b'<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [5 0 R 6 0 R] /D << /OFF [6 0 R] >> >> >>'
        data=pdf_bytes(b'/OC /A BDC 0 0 m 1 1 l S EMC /OC /B BDC 2 2 m 3 3 l S EMC',resources=b'/Properties << /A 5 0 R /B 6 0 R >>',objects=objects)
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'oc.pdf'
            # The longer catalog shifts every later xref offset: objects are re-found by header.
            path.write_bytes(data.replace(b'<< /Type /Catalog /Pages 2 0 R >>',catalog));scene=read_pdf(path)
        layers={l['name']:l for l in scene['layers']}
        self.assertIn('Layer',layers);self.assertIn('Hidden)',layers);self.assertEqual(layers['Hidden)'].get('flags'),{'off':True})
        visible={e['layerId']:e['visible'] for e in scene['entities']}
        self.assertTrue(visible['Layer']);self.assertFalse(visible['Hidden)']);self.assertTrue({'PDF_XREF_OFFSET_REPAIRED','PDF_XREF_RECONSTRUCTED'}&{i['code'] for i in scene['issues']})

    def test_corrupt_and_encrypted_inputs_fail_clearly(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'e.pdf';path.write_bytes(pdf_bytes(b'0 0 m 1 1 l S').replace(b'/Root 1 0 R',b'/Root 1 0 R /Encrypt 4 0 R'))
            with self.assertRaisesRegex(DwgError,'ENCRYPTED'):read_pdf(path)
            path.write_bytes(b'%PDF-1.4\nnothing here')
            with self.assertRaises(DwgError):read_pdf(path)


class SvgInput(unittest.TestCase):
    def read(self,text):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'t.svg';path.write_text(text,encoding='utf8');return read_svg(path)
    def world(self,entity,point):return [round(v,6) for v in transform(entity['matrix'],[*point,0.])]

    def test_viewbox_physical_units_and_aspect_ratio(self):
        scene=self.read('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 200 100"><line x1="0" y1="0" x2="200" y2="100" stroke="red"/></svg>')
        self.assertEqual(scene['units']['unit'],'mm');line=scene['entities'][0]
        self.assertEqual(self.world(line,line['geometry']['vertices'][0][:2]),[0.,50.,0.])  # top-left -> y=50 mm
        self.assertEqual(self.world(line,line['geometry']['vertices'][1][:2]),[100.,0.,0.])
        self.assertEqual(line['style']['rgb'],0xff0000);self.assertAlmostEqual(line['style']['strokeWidth'],.5)
        scene=self.read('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100" viewBox="0 0 100 100"><line x2="100" stroke="#000"/></svg>')
        line=scene['entities'][0]  # xMidYMid meet centres the square viewBox horizontally
        self.assertEqual([v[:2] for v in line['geometry']['vertices']],[[100.,100.],[200.,100.]])
        self.assertEqual(line['matrix'],list(IDENTITY))  # stroke geometry is baked: strokeWidth is a world width

    def test_nested_transforms_skew_rotate_centre_and_stroke_scaling(self):
        scene=self.read('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="translate(10 0) scale(2)"><g transform="rotate(90 5 5)">'
            '<line x1="5" y1="5" x2="10" y2="5" stroke="blue" stroke-width="0.5"/></g><line transform="skewX(45)" x1="0" y1="10" x2="0" y2="20" stroke="blue"/></g></svg>')
        rotated,skewed=scene['entities']
        self.assertEqual([round(v,9) for v in rotated['geometry']['vertices'][1][:2]],[20.,80.])  # rotate about (5,5): (10,5)->(5,10); then 2x+10, flip y
        self.assertAlmostEqual(rotated['style']['strokeWidth'],1.)
        self.assertEqual([round(v,9) for v in skewed['geometry']['vertices'][1][:2]],[50.,60.])

    def test_path_grammar_relative_repeats_smooth_and_arc_flags(self):
        paths,problem=subpaths('m10 10 5 0 0 5 h-5 z M0 0 C0 10 10 10 10 0 S20 -10 20 0 Q25 10 30 0 T40 0 a5 5 0 1010 0 a1 1 0 001 1',.01)
        self.assertIsNone(problem)
        self.assertEqual(paths[0]['points'],[[10.,10.],[15.,10.],[15.,15.],[10.,15.]]);self.assertTrue(paths[0]['closed'])
        points=paths[1]['points'];self.assertIn([10.,0.],points);self.assertIn([20.,0.],points);self.assertIn([40.,0.],points)
        self.assertAlmostEqual(points[-1][0],51.);self.assertAlmostEqual(points[-1][1],1.)
        bulge=max(points[points.index([40.,0.]):],key=lambda p:abs(p[1]))  # half circle of radius 5
        self.assertAlmostEqual(abs(bulge[1]),5.,delta=.02)
        smooth=[p for p in points if 10<p[0]<20];self.assertTrue(any(p[1]<-5 for p in smooth))  # reflected S control
        arc=path_points('M 190 85 A 20 20 0 0 1 210 65')[0];self.assertEqual(arc[0],[190.,85.,0.]);self.assertEqual(arc[-1],[210.,65.,0.])

    def test_css_cascade_inheritance_current_color_and_named_colors(self):
        scene=self.read('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><style>.a{fill:none;stroke:#0f0} g .b{stroke:rgb(0,0,255)} #c{stroke:red!important} line{stroke-width:3}</style>'
            '<g color="teal" stroke-linecap="round"><line class="a" x2="1"/><line class="a b" x2="1"/><line id="c" class="b" style="stroke:green" x2="1"/>'
            '<line stroke="currentColor" x2="1"/><rect width="5" height="5" fill="rebeccapurple" style="fill-opacity:.5"/></g></svg>')
        strokes=[e['style'] for e in scene['entities'] if e['geometry']['kind']=='LWPOLYLINE']
        self.assertEqual([s['rgb'] for s in strokes],[0x00ff00,0x0000ff,0xff0000,0x008080])
        self.assertTrue(all(s['linecap']=='round' and s['strokeWidth']==3 for s in strokes))
        hatch=next(e for e in scene['entities'] if e['geometry']['kind']=='HATCH')
        self.assertEqual(hatch['style'],{'rgb':0x663399,'opacity':.5})

    def test_use_symbol_rounded_rect_circle_and_dashes(self):
        scene=self.read('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100"><defs><symbol id="s" viewBox="0 0 10 10">'
            '<circle cx="5" cy="5" r="5" fill="none" stroke="black" stroke-dasharray="2 1" stroke-dashoffset="1"/></symbol></defs>'
            '<use xlink:href="#s" x="20" y="20" width="20" height="20"/><rect x="50" y="50" width="20" height="10" rx="5" fill="red"/></svg>')
        circle=next(e for e in scene['entities'] if e['geometry']['kind']=='CIRCLE')
        self.assertEqual([round(v,9) for v in circle['geometry']['center'][:2]],[30.,70.]);self.assertAlmostEqual(circle['geometry']['radius'],10.)
        self.assertAlmostEqual(circle['style']['strokeWidth'],2.)
        pattern=next(l for l in scene['linetypes'] if l['id']=='svg:'+circle['style']['resolvedLinetypeHandle'])
        self.assertEqual([d['length'] for d in pattern['dashes']],[2.,-2.,2.])  # 2/1 dashes, offset 1, symbol scale 2
        compiled=primitive(next(e for e in scene['entities'] if e['geometry']['kind']=='HATCH'),.01)
        xs=[p[0] for f in compiled['fills'] for p in f];self.assertAlmostEqual(min(xs),50.,places=3);self.assertAlmostEqual(max(xs),70.,places=3)
        area=sum(abs((b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]))/2+abs((c[0]-a[0])*(d[1]-a[1])-(d[0]-a[0])*(c[1]-a[1]))/2 for a,b,c,d in compiled['fills'])
        self.assertAlmostEqual(area,200-(4-math.pi)*25,delta=.5)

    def test_fill_rule_mesh_opacity_and_hidden_content(self):
        scene=self.read('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0H10V10H0Z M2 2H8V8H2Z" fill="#123"/>'
            '<path d="M0 0H10V10H0Z M2 2H8V8H2Z" fill-rule="evenodd" fill="#123"/><rect width="5" height="5" opacity="0"/><rect width="5" height="5" display="none"/></svg>')
        kinds=[e['geometry']['kind'] for e in scene['entities']];self.assertEqual(kinds,['MESH','HATCH'])
        self.assertEqual(scene['entities'][0]['style']['rgb'],0x112233)

    def test_doctype_allowed_entities_rejected_and_text_anchor(self):
        scene=self.read('<?xml version="1.0"?><!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">'
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="50" y="20" font-size="10" text-anchor="middle" font-family="Times New Roman">a{b}<tspan fill="red">c</tspan></text></svg>')
        black,red=scene['entities'];self.assertEqual(black['geometry']['text'],'a\\{b\\}');self.assertEqual(red['geometry']['text'],'c')
        self.assertEqual((black['style']['rgb'],red['style']['rgb']),(0,0xff0000))
        from cad_native.text_layout import layout
        widths=[layout(e['geometry'],e['textStyle'])['width'] for e in (black,red)];left,right=self.world(black,[0,0]),self.world(red,[0,0])
        self.assertAlmostEqual(left[0]+sum(widths)/2,50.,places=6);self.assertEqual(left[1],80.);self.assertAlmostEqual(right[0],left[0]+widths[0],places=6)
        with self.assertRaises(DwgError):self.read('<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"/>')


if __name__=='__main__':unittest.main()
