import math,tempfile,unittest
from pathlib import Path
from cad_native.geometry import IDENTITY,inverse,multiply,transform,occurrences
from cad_native.annotation import bind
from cad_native.curve_export import commands
from cad_native.presentation import svg,pdf
from cad_native.pdf_input import read as read_pdf
from cad_native.scene import primitive
from cad_native.large_view import robust_origin
from cad_native.text_layout import layout,text_matrix
from test_geometry import scene


def pdf_fixture(path,content):
    parts=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
           b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources << /Properties << /L << /Type /OCG /Name (CAD-LAYER) >> >> >> /Contents 4 0 R >>',
           b'<< /Length '+str(len(content)).encode()+b' >>\nstream\n'+content+b'\nendstream']
    data=bytearray(b'%PDF-1.4\n');offsets=[]
    for i,part in enumerate(parts,1):offsets.append(len(data));data.extend(f'{i} 0 obj\n'.encode()+part+b'\nendobj\n')
    start=len(data);data.extend(b'xref\n0 5\n0000000000 65535 f \n')
    for offset in offsets:data.extend(f'{offset:010} 00000 n \n'.encode())
    data.extend(f'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF'.encode());path.write_bytes(data)


class RenderFixes(unittest.TestCase):
    def test_svg_paper_is_hidden_but_white_artwork_remains(self):
        from cad_native.svg_input import read
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'paper.svg'
            path.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="white"/><rect x="10" y="10" width="20" height="20" fill="white"/><text fill="none">hidden</text><line x2="90" stroke="black" stroke-width="4"/></svg>',encoding='utf8')
            model=read(path)
            self.assertIn('SVG_PAPER_BACKDROP_HIDDEN',[i['code'] for i in model['issues']])
            self.assertEqual(len(model['entities']),2)
            self.assertEqual(model['entities'][0]['style']['rgb'],0xffffff)
            self.assertEqual(model['entities'][1]['style']['strokeWidth'],4.)

    def test_rational_quarter_circle_and_native_dxf_spline(self):
        from cad_native import dxf
        g={'kind':'SPLINE','degree':2,'knots':[0.,0.,0.,1.,1.,1.],'controlPoints':[[100.,0.,0.],[100.,100.,0.],[0.,100.,0.]],'weights':[1.,math.sqrt(.5),1.],'rational':True}
        entity={'id':'s','nativeType':'SPLINE','layerId':'L','geometry':g,'matrix':IDENTITY,'style':{'aci':3}}
        result=primitive(entity,.01)
        self.assertEqual(result['status'],'supported');self.assertAlmostEqual(result['length'],math.pi*50,places=4)
        for p in result['paths'][0]:self.assertAlmostEqual(math.hypot(p[0],p[1]),100.,places=8)
        with tempfile.TemporaryDirectory() as temp:
            output=Path(temp)/'spline.dxf';dxf.write({'entities':[entity],'layers':[{'id':'L','name':'L'}],'units':{'unit':'mm'}},output,.01)
            restored=dxf.read(output);spline=next(e for e in restored['entities'] if e['geometry']['kind']=='SPLINE')
            self.assertEqual(spline['geometry']['controlPoints'],g['controlPoints']);self.assertAlmostEqual(primitive(spline,.01)['length'],math.pi*50,places=4)

    def test_middle_text_uses_native_alignment_anchor(self):
        g={'kind':'ATTRIB','text':'X','height':250.,'widthFactor':.9,'horizontalAlign':4,'verticalAlign':0,'alignmentPoint':[1000.,2000.,0.],'insertion':[0,0,0]}
        result=layout(g,{'fontName':'Arial'})
        run=result['lines'][0][0]
        self.assertAlmostEqual(run['x'],-run['advance']/2)
        self.assertEqual(run['y'],-125)
        self.assertEqual(transform(text_matrix({'geometry':g,'matrix':IDENTITY}),[0,0,0]),[1000,2000,0])

    def test_aligned_and_fit_text_stay_on_their_two_native_points(self):
        from cad_native.geometry import transform
        from cad_native.text_layout import layout,text_matrix
        for mode in (3,5):
            g={'kind':'TEXT','text':'G1','height':10.,'widthFactor':1.,'horizontalAlign':mode,
               'verticalAlign':0,'insertion':[10.,20.,0.],'alignmentPoint':[10.,70.,0.]}
            result=layout(g,{'fontName':'Arial'})
            matrix=text_matrix({'geometry':g,'matrix':IDENTITY})
            self.assertEqual(transform(matrix,[0.,0.,0.]),g['insertion'])
            self.assertAlmostEqual(matrix[1],-1.)
            self.assertAlmostEqual(matrix[4],1.)
            self.assertAlmostEqual(result['width'],50.,places=5)

    def test_closed_lwpolyline_emits_its_last_edge(self):
        result=primitive({'id':'closed','geometry':{'kind':'LWPOLYLINE','vertices':[[0.,0.,0.],[10.,0.,0.],[10.,5.,0.],[0.,5.,0.]],'bulges':[],'closed':True},'matrix':IDENTITY})
        path=result['paths'][0]
        self.assertEqual(path[0],path[-1])
        self.assertEqual(len(path),5)

    def test_large_view_origin_ignores_isolated_remote_samples(self):
        samples=[float(value) for value in range(50)]+[10_000_000.]
        samples.sort()
        self.assertEqual(robust_origin(samples),25.)

    def test_decoded_multiline_attribute_keeps_its_available_text_visible(self):
        result=primitive({'id':'attribute','nativeType':'ATTRIB','decodeStatus':'partial',
            'unsupportedReason':'Multiline attribute extension fields not yet decoded',
            'geometry':{'kind':'ATTRIB','text':'G1','height':10.,'insertion':[0.,0.,0.]},'matrix':IDENTITY})
        self.assertEqual(result['status'],'supported')
        self.assertEqual(result['text']['text'],'G1')

    def test_unrelated_partial_entities_remain_excluded_from_display(self):
        result=primitive({'id':'partial','nativeType':'ATTRIB','decodeStatus':'partial',
            'unsupportedReason':'Unknown attribute format',
            'geometry':{'kind':'ATTRIB','text':'G1','height':10.,'insertion':[0.,0.,0.]},'matrix':IDENTITY})
        self.assertEqual(result['status'],'unsupported')

    def test_named_annotation_context_and_attribute_inherited_layer(self):
        db=scene();db['8']['color']={'colorMethod':195,'rgb':3}
        db['20']['extensionDictionaryHandle']='40';db['20']['attributeHandles']=['30A']
        db.update({'C':{'nativeType':'DICTIONARY','entries':[{'name':'AcDbVariableDictionary','handle':'V'}]},
                   'V':{'nativeType':'DICTIONARY','entries':[{'name':'CANNOSCALE','handle':'VAR'}]},'VAR':{'nativeType':'DICTIONARYVAR','value':'1:100'},
                   '40':{'nativeType':'DICTIONARY','entries':[{'name':'AcDbContextDataManager','handle':'41'}]},
                   '41':{'nativeType':'DICTIONARY','entries':[{'name':'ACDB_ANNOTATIONSCALES','handle':'42'}]},
                   '42':{'nativeType':'DICTIONARY','entries':[{'name':'*A1','handle':'43'}]},
                   '43':{'handle':'43','nativeType':'ACDB_BLKREFOBJECTCONTEXTDATA_CLASS','decodeStatus':'decoded','scaleHandle':'44','insertion':[100.,200.,0.],'rotation':0.,'scale':[100.,100.,100.]},
                   '44':{'nativeType':'SCALE','name':'1:100'},
                   '30A':{'nativeType':'ATTRIB','handle':'30A','layerHandle':'7','decodeStatus':'decoded','style':{'aci':256},'geometry':{'kind':'ATTRIB','insertion':[100,200,0],'normal':[0,0,1]}}})
        self.assertEqual(bind(db),'1:100')
        rows,_=occurrences(db);leaf=next(x for x in rows if x['entityHandle']=='30')
        self.assertEqual(transform(leaf['worldMatrix'],[11,22,0]),[200,400,0])
        attribute=next(x for x in rows if x['entityHandle']=='30A')
        self.assertEqual(attribute['effectiveLayerHandle'],'8');self.assertEqual(attribute['style']['resolvedAci'],3)
        self.assertAlmostEqual(multiply(leaf['worldMatrix'],inverse(leaf['worldMatrix']))[0],1.)

    def test_pdf_paper_rule_retains_real_white_fill_and_stroke_width(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'test.pdf'
            pdf_fixture(path,b'1 1 1 rg 0 0 100 100 re f /OC /L BDC 0 0 0 RG 4 w 0 0 m 90 90 l S 1 1 1 rg 10 10 20 20 re f EMC')
            result=read_pdf(path)
            self.assertIn('PDF_PAPER_BACKDROP_HIDDEN',[x['code'] for x in result['issues']])
            self.assertEqual(result['layers'][1]['name'],'CAD-LAYER')
            line=next(x for x in result['entities'] if x['geometry']['kind']=='LINE_SEGMENTS')
            self.assertEqual(line['style']['strokeWidth'],4.)
            white=next(x for x in result['entities'] if x['style']['rgb']==0xffffff)
            self.assertEqual(max(p[0] for p in white['geometry']['vertices']),30.)
            self.assertEqual(result['entities'][0]['geometry']['kind'],'LINE_SEGMENTS')

    def test_variable_width_preserves_centerline_length(self):
        e={'id':'p','geometry':{'kind':'LWPOLYLINE','vertices':[[0,0,0],[10,0,0]],'widths':[[2,4]],'bulges':[]},'matrix':IDENTITY}
        result=primitive(e)
        self.assertEqual(result['length'],10.)
        self.assertEqual(result['paths'],[]);self.assertEqual(len(result['fills']),1)
        self.assertEqual(result['fills'][0],[[0,1,0],[0,-1,0],[10,-2,0],[10,2,0]])
        e['geometry']['vertices'].append([20,0,0]);e['geometry']['widths'].append([0,0])
        result=primitive(e)
        self.assertEqual(result['paths'],[[[10,0,0],[20,0,0]]])
        self.assertEqual(result['length'],20.)

    def test_curves_export_as_cubic_with_lineweight(self):
        entity={'id':'c','nativeType':'CIRCLE','decodeStatus':'decoded','visible':True,'layerId':'L','matrix':list(IDENTITY),'geometry':{'kind':'CIRCLE','center':[2,3,0],'radius':100,'normal':[0,0,1]},'style':{'aci':3,'resolvedLineweightMm':.7}}
        path=commands(entity,.01)
        self.assertEqual(path[0][0],'M');self.assertEqual(path[-1][0],'Z');self.assertTrue(any(op=='C' for op,_ in path))
        previous=path[0][1][0]
        for op,points in path[1:]:
            if op!='C':continue
            a,b,c=points
            for t in (.25,.5,.75):
                p=[(1-t)**3*previous[k]+3*(1-t)**2*t*a[k]+3*(1-t)*t*t*b[k]+t**3*c[k] for k in range(3)]
                self.assertLess(abs(math.hypot(p[0]-2,p[1]-3)-100),.01)
            previous=c
        model={'source':{},'units':{'unit':'mm'},'layers':[{'id':'L','name':'L'}],'entities':[entity],'issues':[]}
        with tempfile.TemporaryDirectory() as tmp:
            output=Path(tmp)/'curve.svg';details=svg(model,output,tolerance=.01)
            data=output.read_text(encoding='utf8');self.assertIn(' C',data)
            # 0.7 mm paper lineweight in user units of the shared plot frame (same as the PDF).
            width=float(data.split('stroke-width="')[1].split('"')[0])
            self.assertAlmostEqual(width*details['plot']['pointsPerDrawingUnit'],.7*72/25.4,places=9)
            pdf(model,Path(tmp)/'curve.pdf',tolerance=.01)
            recovered=read_pdf(Path(tmp)/'curve.pdf')
            self.assertTrue(recovered['entities'])


if __name__=='__main__':unittest.main()
