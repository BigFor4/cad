import re,tempfile,unittest,zlib
from pathlib import Path
from cad_native import dxf
from cad_native.geometry import IDENTITY
from cad_native.hatch_render import render
from cad_native.presentation import pdf,svg
from cad_native.stroke import WEIGHTS,dxf_code,paper_points
from cad_native.svg import ACI,color


def entity(id,g,style,layer='L',**extra):
    return {'id':id,'layerId':layer,'matrix':list(IDENTITY),'geometry':g,'style':style,'visible':True,'nativeType':g['kind'],**extra}


def model(*entities,layers=None):
    return {'units':{'unit':'mm'},'source':{},'issues':[],'layers':layers or [{'id':'L','name':'L','flags':{'lineweightCode':9},'color':{'colorMethod':195,'rgb':1}}],'entities':list(entities)}


def pdf_content(path):
    data=Path(path).read_bytes()
    streams=[zlib.decompress(m.group(1)) for m in re.finditer(rb'stream\n(.*?)\nendstream',data,re.S)]
    return max(streams,key=lambda s:s.count(b' S'))


def dxf_pairs(path):
    lines=Path(path).read_text(encoding='utf-8').split('\n');return list(zip(lines[::2],lines[1::2]))


class ColourTests(unittest.TestCase):
    def test_aci_palette_matches_autocad_plot(self):
        # Values observed in the AutoCAD plot of the ECS sample (ACI 12/82/136/212/214/252/11).
        for aci,value in ((12,0xcc0000),(82,0x33cc00),(136,0x007f7f),(212,0xcc00cc),(214,0x990099),(252,0x848484),(11,0xff7f7f),(250,0x333333)):
            self.assertEqual(ACI[aci],value,aci)

    def test_ink_contrasts_with_background_but_true_colour_is_kept(self):
        self.assertEqual(color({'resolvedAci':7},True),'#000000');self.assertEqual(color({'resolvedAci':7},False),'#ffffff')
        self.assertEqual(color({'aci':256,'resolvedAci':255},True),'#000000')  # white index ink on white paper
        self.assertEqual(color({'aci':0},True),'#000000')  # unresolved ByBlock
        self.assertEqual(color({'rgb':0xffffff},True),'#ffffff')  # masks/true white stay white


class PlotWidthTests(unittest.TestCase):
    def scene(self):
        line=lambda id,y,style:entity(id,{'kind':'LINE','start':[0,y,0],'end':[100,y,0]},style)
        square={'kind':'LWPOLYLINE','vertices':[[0,20,0],[50,20,0],[50,40,0],[0,40,0]],'bulges':[],'closed':True}
        return model(line('thick',0,{'resolvedLineweightMm':.5}),line('hair',5,{'resolvedLineweightMm':0.}),
            line('pdfhair',10,{'rgb':0,'strokeWidth':0.,'linecap':'butt','linejoin':'miter'}),
            entity('square',square,{'resolvedLineweightMm':2.11}))

    def test_svg_and_pdf_share_paper_widths_hairline_and_joins(self):
        with tempfile.TemporaryDirectory() as tmp:
            sv,pd=Path(tmp)/'a.svg',Path(tmp)/'a.pdf';details=svg(self.scene(),sv);pdf(self.scene(),pd)
            text=sv.read_text(encoding='utf-8');scale=details['plot']['pointsPerDrawingUnit']
            self.assertTrue(re.search(r'<svg [^>]*width="[\d.]+pt" height="[\d.]+pt"',text))
            widths={m.group(1):m.group(2) for m in re.finditer(r'data-cad-entity-id="(\w+)"[^>]*stroke-width="([\d.e-]+)"',text)}
            self.assertAlmostEqual(float(widths['thick'])*scale,.5*72/25.4,places=6)
            self.assertNotIn('non-scaling',re.search(r'<path[^>]*"thick"[^>]*>',text).group(0))
            for hair in ('hair','pdfhair'):self.assertIn('stroke-width="1" vector-effect="non-scaling-stroke"',re.search(rf'<path[^>]*"{hair}"[^>]*>',text).group(0))
            square=re.search(r'<path[^>]*"square"[^>]*>',text).group(0)
            self.assertEqual(square.count('M'),1);self.assertIn('Z',square);self.assertIn('stroke-linejoin="round"',square)
            content=pdf_content(pd).decode()
            self.assertRegex(content,r' 1\.41732\d* w 1 J 1 j')  # 0.5 mm in points, round caps/joins
            self.assertEqual(len(re.findall(r'\b0 w 0 J 0 j',content)),1)  # PDF-source hairline keeps its caps
            self.assertIn(' 0 w 1 J 1 j',content)  # 0 mm lineweight is a device hairline
            self.assertEqual(paper_points({'strokeWidth':2.},3.,[2,0,0,0,0,2,0,0,0,0,1,0,0,0,0,1]),12.)  # geometric width follows the entity matrix

    def test_masks_follow_draw_order_with_background_colour(self):
        under=entity('under',{'kind':'LINE','start':[-5,1,0],'end':[40,1,0]},{'resolvedAci':1})
        text=entity('note',{'kind':'MTEXT','text':'MASK','height':2.5,'insertion':[0,2.5,0],'rectangleWidth':30,'backgroundFlags':2},{'resolvedAci':7},textStyle={'fontName':'Arial'})
        wipe=entity('wipe',{'kind':'WIPEOUT','insertion':[50,0,0],'uAxis':[1,0,0],'vAxis':[0,1,0],'boundary':[[0,0],[9,0],[9,9],[0,9]]},{'resolvedAci':7},displayOnly=True)
        over=entity('over',{'kind':'LINE','start':[-5,0,0],'end':[70,0,0]},{'resolvedAci':3})
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'m.svg';svg(model(under,text,wipe,over),path);data=path.read_text(encoding='utf-8')
            order=[data.index(k) for k in ('"under"','data-cad-entity-id="note" data-cad-role="background-mask"','<text','"wipe" data-cad-role="background-mask"','"over"')]
            self.assertEqual(order,sorted(order))
            self.assertRegex(data,r'"note" data-cad-role="background-mask" d="[^"]+" fill="#ffffff"')
            path=Path(tmp)/'model.svg';svg(model(under,text),path,paper=False);data=path.read_text(encoding='utf-8')
            self.assertIn('style="background-color:#212830"',data);self.assertRegex(data,r'background-mask" d="[^"]+" fill="#212830"')

    def test_hatch_pattern_dots_are_kept(self):
        g={'solid':False,'paths':[{'kind':'polyline','vertices':[[0,0,0],[10,0,0],[10,10,0],[0,10,0]],'bulges':[]}],'elevation':0.,
           'patternLines':[{'angle':0.,'base':[0,.5],'offset':[0,1],'dashes':[0.,-1.]}]}
        paths,_=render(g,IDENTITY,1.)
        self.assertTrue(paths);self.assertTrue(all(a==b for a,b in paths))


class DxfLineweightTests(unittest.TestCase):
    def test_layer_and_entity_370_keep_enums_and_standard_values(self):
        layers=[{'id':'L','name':'Walls','flags':{'lineweightCode':9},'color':{'colorMethod':195,'rgb':1}},{'id':'D','name':'Notes','flags':{'lineweightCode':31},'color':{'colorMethod':195,'rgb':255}}]
        line=lambda id,style,layer='L':entity(id,{'kind':'LINE','start':[0,0,0],'end':[1,0,0]},style,layer)
        wide=entity('wide',{'kind':'LWPOLYLINE','vertices':[[0,0,0],[10,0,0],[10,5,0]],'bulges':[0,.5],'widths':[],'constantWidth':2.,'closed':False},{'lineweightCode':29,'resolvedLineweightMm':.35})
        wide['matrix']=[3,0,0,1,0,3,0,2,0,0,1,0,0,0,0,1]
        solid=entity('solid',{'kind':'SOLID','vertices':[[0,0,0],[1,0,0],[0,1,0],[1,1,0]]},{'resolvedAci':7})
        scene=model(line('bylayer',{'lineweightCode':29,'resolvedLineweightMm':.35}),line('default',{'lineweightCode':31,'resolvedLineweightMm':.25},'D'),
            line('byblock',{'lineweightCode':30,'resolvedLineweightMm':.5}),line('odd',{'lineweightMm':.17}),line('drawn',{'rgb':0xffffff}),wide,solid,layers=layers)
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'w.dxf';dxf.write(scene,path);pairs=dxf_pairs(path)
            records=[];current=None
            for code,value in pairs:
                if code=='0':current={'type':value,'pairs':[]};records.append(current)
                elif current:current['pairs'].append((int(code),value))
            get=lambda r,c:next((v for k,v in r['pairs'] if k==c),None)
            layer={get(r,2):get(r,370) for r in records if r['type']=='LAYER'}
            self.assertEqual((layer['Walls'],layer['Notes'],layer['0']),('35','-3','-3'))
            lines=[get(r,370) for r in records if r['type']=='LINE']
            self.assertEqual(lines,['-1','-3','50','18','-3'])
            allowed={str(v) for v in (-3,-2,-1,*WEIGHTS)}
            self.assertTrue(all(v in allowed for c,v in pairs if c=='370'))
            poly=next(r for r in records if r['type']=='LWPOLYLINE')
            self.assertEqual(float(get(poly,43)),6.);self.assertEqual(float(get(poly,42)),.5);self.assertEqual(get(poly,370),'-1')
            self.assertEqual([float(v) for k,v in poly['pairs'] if k==10],[1.,31.,31.])
            self.assertTrue(any(r['type']=='SOLID' for r in records));self.assertFalse(any(r['type']=='3DFACE' for r in records))
            for name in ('APPID','BLOCK_RECORD','LTYPE','DIMSTYLE','ACDBPLACEHOLDER'):self.assertIn(name,[r['type'] for r in records])

    def test_reader_maps_370_enums(self):
        text='0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1024\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nLAYER\n2\nA\n62\n1\n370\n-3\n0\nLAYER\n2\nB\n62\n2\n370\n50\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n'
        for layer,weight in (('A',None),('B',None),('B','-3'),('B','211'),('A','17')):
            text+='0\nLINE\n8\n'+layer+'\n'+('370\n'+weight+'\n' if weight else '')+'10\n0\n20\n0\n30\n0\n11\n1\n21\n0\n31\n0\n'
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'r.dxf';path.write_text(text+'0\nENDSEC\n0\nEOF\n');scene=dxf.read(path)
            self.assertEqual([e['style']['lineweightMm'] for e in scene['entities']],[.25,.5,.25,2.11,.18])
            self.assertEqual([e['style']['lineweightCode'] for e in scene['entities']],[29,29,31,23,5])
            self.assertEqual(dxf_code(scene['entities'][0]['style'],scene['layers'][0]),-1)


if __name__=='__main__':unittest.main()
