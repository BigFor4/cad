"""Original SVG/PDF vector writers over the same bounded CADVIEW display list.

Both writers share one plot frame: the drawing is fitted to a content-sized sheet whose
long side is about A3. Paper lineweights stay absolute millimetres and geometric widths
scale with the drawing, as an AutoCAD model-space 'fit' plot with object lineweights.
Painting follows native draw order, so WIPEOUT and MTEXT background masks hide only
what lies beneath them."""
import base64
import html
import json
import struct
import zlib
from pathlib import Path
from .geometry import IDENTITY, transform
from .svg import rgb, ink, background
from .text_layout import font
from .view import build_view
from .stroke import paper_points, cap_join

SHEET=(1150.,802.);MARGIN=20.


def analytic_paths(scene,tolerance):
    from .curve_export import commands
    patterns={p['id']:p for p in scene.get('linetypes',[])};result={}
    for entity in scene['entities']:
        pattern=patterns.get(entity.get('sourceId','')+':'+str(entity.get('style',{}).get('resolvedLinetypeHandle')))
        if pattern and pattern.get('dashes'):continue
        path=commands(entity,tolerance)
        if path:result[entity['id']]=path
    return result


def gzip_payload(data):
    """Raw JSON of a gzip member; the PDF stream applies its own FlateDecode."""
    import gzip
    return gzip.decompress(data)


def pdf_number(value):
    # ISO 32000 real numbers do not support exponent notation. Tiny rotation
    # residues formatted with %g otherwise corrupt the operand stack of Tm.
    return format(value,'.12f').rstrip('0').rstrip('.') or '0'


def display(scene,tolerance):
    manifest,parts=build_view(scene,tolerance)
    binary=b''.join(parts);origin=manifest['coordinates']['origin'];objects=[];points=[]
    for item in manifest['objects']:
        if not item['visible']:continue
        d=item['positions'];values=struct.unpack_from('<'+'f'*d['length'],binary,d['offset'])
        vertices=[[values[i+k]+origin[k] for k in range(3)] for i in range(0,len(values),3)]
        if item['kind']=='IndexedMesh':
            d=item['indices'];indices=struct.unpack_from('<'+'I'*d['length'],binary,d['offset'])
            vertices=[vertices[i] for i in indices];item={**item,'kind':'Triangles'}
        objects.append((item,vertices));points.extend(vertices)
    texts=[item for item in manifest['texts'] if item['visible']]
    for item in texts:
        x,y,X,Y=item['layout']['inkBounds']
        points.extend(transform(item['matrix'],[a,b,0]) for a,b in ((x,y),(X,y),(X,Y),(x,Y)))
    bounds=[min(p[0] for p in points),min(p[1] for p in points),max(p[0] for p in points),max(p[1] for p in points)] if points else [0,0,1,1]
    return manifest,objects,texts,bounds


def plot_frame(bounds):
    """Points per drawing unit, sheet origin and sheet size shared by SVG and PDF."""
    x,y,X,Y=bounds;scale=min(SHEET[0]/max(X-x,1.),SHEET[1]/max(Y-y,1.))
    return scale,MARGIN-x*scale,MARGIN-y*scale,(X-x)*scale+2*MARGIN,(Y-y)*scale+2*MARGIN


def wipeouts(scene):
    from .wipeout import boundary
    result={}
    for entity in scene['entities']:
        g=entity.get('geometry') or {}
        if g.get('kind')=='WIPEOUT' and entity.get('visible',True) and g.get('boundary'):
            result[entity['id']]=[transform(entity.get('matrix',IDENTITY),p) for p in boundary(g)]
    return result


def mask_color(value):
    """MTEXT background CMC: true colour, ACI, else foreground ink."""
    value=value or {};method=value.get('colorMethod')
    if method==194:return {'rgb':value.get('rgb',0)}
    if method==195:return {'aci':value.get('rgb',7)&255}
    return {'aci':value.get('aci') or 7}


def text_mask(item,paper):
    """MTEXT background mask: drawing background colour (flag 2) or its own colour (flag 1)."""
    from .text_overview import text_extent_bounds
    g=item.get('geometry') or {};flags=int(g.get('backgroundFlags') or 0)
    if g.get('kind')!='MTEXT' or not flags&3 or item.get('decoration') or not item['layout'].get('inkBounds'):return None
    x1,y1,x2,y2=text_extent_bounds(g,item['layout']['inkBounds'])
    if x2<=x1 or y2<=y1:return None
    pad=max(0.,float(g.get('height') or 1.))*max(0.,float(g.get('backgroundScale') or 1.5)-1.)*.5
    corners=[transform(item['matrix'],[a,b,0.]) for a,b in ((x1-pad,y1-pad),(x2+pad,y1-pad),(x2+pad,y2+pad),(x1-pad,y2+pad))]
    return corners,background(paper) if flags&2 else rgb(mask_color(g.get('backgroundColor')),paper)


def polyline_commands(vertices,segmented):
    """One subpath per polyline so joins apply; display segments re-chain where they meet."""
    runs=[]
    if segmented:
        for a,b in zip(vertices[::2],vertices[1::2]):
            if runs and runs[-1][-1]==a:runs[-1].append(b)
            else:runs.append([a,b])
    elif len(vertices)>1:runs=[vertices]
    commands=[]
    for run in runs:
        closed=len(run)>3 and run[0]==run[-1]
        commands.append(('M',[run[0]]));commands.extend(('L',[p]) for p in (run[1:-1] if closed else run[1:]))
        if closed:commands.append(('Z',[]))
    return commands


def paint(scene,tolerance,paper):
    """Display operations in native draw order with one shared plot frame."""
    manifest,objects,texts,bounds=display(scene,tolerance);holes=wipeouts(scene)
    points=[p for polygon in holes.values() for p in polygon]
    if points:
        bounds=[min(bounds[0],*(p[0] for p in points)),min(bounds[1],*(p[1] for p in points)),
                max(bounds[2],*(p[0] for p in points)),max(bounds[3],*(p[1] for p in points))]
    frame=plot_frame(bounds);scale=frame[0]
    entities={e['id']:e for e in scene['entities']};analytic=analytic_paths(scene,tolerance);emitted=set();slots={}
    def slot(key):return slots.setdefault(key,([],[],[],[]))
    for key,polygon in holes.items():
        entity=entities[key];slot(key)[0].append(('fill',(entity['layerId'],key,'background-mask'),[polygon],background(paper)))
    for item,vertices in objects:
        style=item['style'];identity=(item['layerId'],item['entityId'],None)
        if item['kind'] in ('Fill','Triangles'):
            polygons=[vertices[i:i+3] for i in range(0,len(vertices),3)] if item['kind']=='Triangles' else [vertices]
            slot(item['entityId'])[1].append(('fill',identity,polygons,rgb(style,paper)));continue
        if item['kind'] in ('Line','LineSegments') and item['entityId'] in analytic:
            if item['entityId'] in emitted:continue
            emitted.add(item['entityId']);commands=analytic[item['entityId']]
        else:commands=polyline_commands(vertices,item['kind']=='LineSegments')
        if not commands:continue
        cap,join=cap_join(style);entity=entities.get(item['entityId'],{})
        slot(item['entityId'])[1].append(('stroke',identity,commands,rgb(style,paper),paper_points(style,scale,entity.get('matrix')),cap,join))
    for item in texts:
        mask=text_mask(item,paper)
        if mask:slot(item['entityId'])[2].append(('fill',(item['layerId'],item['entityId'],'background-mask'),[mask[0]],mask[1]))
        slot(item['entityId'])[3].append(('text',item,rgb(item['style'],paper)))
    order=[e['id'] for e in scene['entities'] if e['id'] in slots];known=set(order)
    operations=[op for key in order+[k for k in slots if k not in known] for part in slots[key] for op in part]
    return manifest,operations,texts,bounds,frame


def plot_report(frame,paper,painted):
    return {'sheetPoints':[round(frame[3],6),round(frame[4],6)],'pointsPerDrawingUnit':frame[0],
        'lineweights':'absolute paper millimetres (0 mm = device hairline); strokeWidth/polyline widths scale with the drawing',
        'caps':'round caps/joins for CAD lineweights; PDF/SVG sources keep their own',
        'background':{'mode':'paper' if paper else 'model','color':f'#{background(paper):06x}','painted':painted},
        'ink':'ACI 7 and unresolved ByBlock/ByLayer contrast with the background; on paper ACI 255 too; true colour unchanged'}


def svg(scene,destination,tolerance=1.,paper=True):
    manifest,operations,texts,bounds,frame=paint(scene,tolerance,paper);x,y,X,Y=bounds
    scale,_,_,page_width,page_height=frame;margin=MARGIN/scale
    fragments=[];font_css={};issues=[issue for item in texts for issue in item['layout']['issues']];signatures={}
    def p(point):return f'{point[0]:.12g},{-point[1]:.12g}'
    def sign(entity,*values):signatures.setdefault(entity,[]).append('|'.join(values))
    def identity(key):
        layer,entity,role=key
        return f'data-cad-layer="{html.escape(layer,quote=True)}" data-cad-entity-id="{html.escape(entity,quote=True)}"'+(f' data-cad-role="{role}"' if role else '')
    for op in operations:
        if op[0]=='fill':
            d=' '.join('M'+' L'.join(p(v) for v in polygon)+' Z' for polygon in op[2])
            sign(op[1][1],'path',d,f'#{op[3]:06x}','','')
            fragments.append(f'<path {identity(op[1])} d="{d}" fill="#{op[3]:06x}"/>');continue
        if op[0]=='stroke':
            _,key,commands,value,points,cap,join=op
            d=' '.join(name+' '.join(p(v) for v in vertices) for name,vertices in commands)
            # A 0 mm lineweight is the thinnest line the device can draw, not an absent stroke.
            width=' stroke-width="1" vector-effect="non-scaling-stroke"' if points<=0 else f' stroke-width="{points/scale:.12g}"'
            sign(key[1],'path',d,'none',f'#{value:06x}','1' if points<=0 else f'{points/scale:.12g}')
            fragments.append(f'<path {identity(key)} d="{d}" fill="none" stroke="#{value:06x}"{width} stroke-linecap="{cap}" stroke-linejoin="{join}"'+(' stroke-miterlimit="10"' if join=='miter' else '')+'/>');continue
        _,item,base=op;m=item['matrix']
        for line in item['layout']['lines']:
            for c in line:
                face,_,_=font(c['family'],c['bold'],c['italic'])
                family='sans-serif'
                if face and not face.embeddingFlags&2:
                    family='cad'+face.sha256[:12]
                    if family not in font_css:font_css[family]=f'@font-face{{font-family:{family};src:url(data:font/ttf;base64,{base64.b64encode(face.data).decode()})}}'
                else:issues.append('FONT_NOT_EMBEDDED')
                v=transform(m,[c['x'],c['y'],0]);w=c['widthFactor']
                affine=[m[0]*w,-m[4]*w,-m[1],m[5],v[0],-v[1]];fill=ink(c['rgb'],paper) if c.get('rgb') is not None else base
                transform_text='matrix('+' '.join(format(a,'.12g') for a in affine)+')'
                sign(item['entityId'],'text',transform_text,f'#{fill:06x}',c['char'])
                fragments.append(f'<text {identity((item["layerId"],item["entityId"],None))} transform="{transform_text}" font-family="{family}" font-size="{c["fontSize"]:.12g}" fill="#{fill:06x}">{html.escape(c["char"])}</text>')
    report=plot_report(frame,paper,not paper)
    # Paper output stays a transparent canvas (no white sheet rectangle in the content).
    # Model colours need their dark background, carried by CSS so it never becomes geometry.
    backdrop='' if paper else f' style="background-color:{report["background"]["color"]}"'
    metadata=html.escape(json.dumps({'complete':False,'unsupported':manifest['metrics']['unsupportedTypes'],'plot':report}))
    from .embedded_scene import pack,fingerprint
    # Source entities for lossless re-import by CAD Native; other SVG tools ignore metadata.
    embedded=base64.b64encode(pack(scene,{key:fingerprint(values) for key,values in signatures.items()})).decode('ascii')
    Path(destination).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" width="{page_width:.8g}pt" height="{page_height:.8g}pt" viewBox="{x-margin:.12g} {-Y-margin:.12g} {X-x+2*margin:.12g} {Y-y+2*margin:.12g}"{backdrop}><metadata>{metadata}</metadata><metadata id="cad-native-scene">{embedded}</metadata><style>{"".join(font_css.values())}</style>{"".join(fragments)}</svg>',encoding='utf-8')
    return {'profile':'static-2d-subset','objects':len(manifest['objects']),'textRuns':len(texts),'issues':sorted(set(issues)),'plot':report,
        'limitations':['Top-view projection; complete plot layouts, clipping, plot style tables and native replay are not preserved.']}


def pdf(scene,destination,tolerance=1.):
    manifest,operations,texts,bounds,frame=paint(scene,tolerance,True)
    scale,ox,oy,page_width,page_height=frame
    contents=[];fonts={};issues=[issue for item in texts for issue in item['layout']['issues']];objects_pdf=[]
    def add(data):objects_pdf.append(data.encode() if isinstance(data,str) else data);return len(objects_pdf)
    def stream(data,extra=''):
        compressed=zlib.compress(data)
        return b'<< /Length '+str(len(compressed)).encode()+b' /Filter /FlateDecode '+extra.encode()+b' >>\nstream\n'+compressed+b'\nendstream'
    def point(p):return pdf_number(p[0]*scale+ox)+' '+pdf_number(p[1]*scale+oy)
    def channels(value):return ' '.join(f'{((value>>k)&255)/255:.5g}' for k in (16,8,0))
    # Each entity's paint is tagged so a CAD Native re-import can restore the source entity.
    tagged=[None];emitted={}
    def tag(entity):
        if entity==tagged[0]:return
        if tagged[0] is not None:contents.append('EMC')
        tagged[0]=entity
        if entity is not None:contents.append('/CadEntity << /Id <'+str(entity).encode('utf-8').hex()+'> >> BDC');emitted[entity]=None
    for op in operations:
        tag(op[1][1] if op[0]!='text' else op[1]['entityId'])
        if op[0]=='fill':
            contents.append(channels(op[3])+' rg\n'+' '.join(point(polygon[0])+' m '+' '.join(point(p)+' l' for p in polygon[1:])+' h' for polygon in op[2])+' f');continue
        if op[0]=='stroke':
            _,_,commands,value,points,cap,join=op
            path=' '.join(' '.join(point(p) for p in vertices)+(' ' if vertices else '')+{'M':'m','L':'l','C':'c','Z':'h'}[name] for name,vertices in commands)
            contents.append(channels(value)+' RG '+pdf_number(points)+' w '+str({'butt':0,'round':1,'square':2}[cap])+' J '+str({'miter':0,'round':1,'bevel':2}[join])+' j\n'+path+' S');continue
        _,item,base=op;m=item['matrix'];current=None
        for line in item['layout']['lines']:
            for c in line:
                face,_,_=font(c['family'],c['bold'],c['italic'])
                if not face or face.embeddingFlags&2:issues.append('FONT_NOT_EMBEDDABLE');continue
                fill=ink(c['rgb'],True) if c.get('rgb') is not None else base
                if fill!=current:contents.append(channels(fill)+' rg');current=fill
                key=face.sha256
                if key not in fonts:fonts[key]={'name':'F'+str(len(fonts)),'face':face,'chars':{}}
                entry=fonts[key];gid=face.glyph(ord(c['char']));entry['chars'][gid]=c['char']
                if gid==0:issues.append('MISSING_GLYPH')
                p=transform(m,[c['x'],c['y'],0]);w=c['widthFactor']
                matrix=[scale*m[0]*w,scale*m[4]*w,scale*m[1],scale*m[5],p[0]*scale+ox,p[1]*scale+oy]
                contents.append(f'BT /{entry["name"]} '+pdf_number(c['fontSize'])+' Tf '+ ' '.join(pdf_number(v) for v in matrix)+f' Tm <{gid:04X}> Tj ET')
    tag(None)
    catalog=add('');pages=add('');page=add('');resources=[]
    for entry in fonts.values():
        face=entry['face'];name=entry['name'];font_file=add(stream(face.data,f'/Length1 {len(face.data)}'))
        descriptor=add(f'<< /Type /FontDescriptor /FontName /CAD{name} /Flags 32 /FontBBox [-2000 -2000 3000 3000] /ItalicAngle 0 /Ascent {face.ascent/face.units*1000} /Descent {face.descent/face.units*1000} /CapHeight {face.cap/face.units*1000} /StemV 80 /FontFile2 {font_file} 0 R >>')
        widths=' '.join(f'{gid} [{face.advance(char)/face.units*1000:.5f}]' for gid,char in entry['chars'].items())
        cid=add(f'<< /Type /Font /Subtype /CIDFontType2 /BaseFont /CAD{name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor {descriptor} 0 R /CIDToGIDMap /Identity /W [{widths}] >>')
        mappings=list(entry['chars'].items());cmap=['/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /CADUnicode def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange']
        for start in range(0,len(mappings),100):
            batch=mappings[start:start+100];cmap.append(f'{len(batch)} beginbfchar')
            cmap.extend(f'<{gid:04X}> <{char.encode("utf-16-be").hex()}>' for gid,char in batch);cmap.append('endbfchar')
        cmap.append('endcmap CMapName currentdict /CMap defineresource pop end end')
        unicode=add(stream('\n'.join(cmap).encode()))
        resource=add(f'<< /Type /Font /Subtype /Type0 /BaseFont /CAD{name} /Encoding /Identity-H /DescendantFonts [{cid} 0 R] /ToUnicode {unicode} 0 R >>')
        resources.append(f'/{name} {resource} 0 R')
    content=add(stream('\n'.join(contents).encode()))
    from .embedded_scene import pack
    # Plot frame maps page points back to drawing units for re-import.
    packed=pack({**scene,'display':{**scene.get('display',{}),'plotFrame':[scale,ox,oy]}},emitted)
    embedded=add(stream(gzip_payload(packed),'/Type /CadNativeScene'))
    objects_pdf[catalog-1]=f'<< /Type /Catalog /Pages {pages} 0 R /CadNativeScene {embedded} 0 R >>'.encode()
    objects_pdf[pages-1]=f'<< /Type /Pages /Kids [{page} 0 R] /Count 1 >>'.encode()
    objects_pdf[page-1]=f'<< /Type /Page /Parent {pages} 0 R /MediaBox [0 0 {page_width:.8g} {page_height:.8g}] /Resources << /Font << {" ".join(resources)} >> >> /Contents {content} 0 R >>'.encode()
    output=bytearray(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');offsets=[0]
    for i,data in enumerate(objects_pdf,1):offsets.append(len(output));output.extend(f'{i} 0 obj\n'.encode()+data+b'\nendobj\n')
    xref=len(output);output.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode())
    for offset in offsets[1:]:output.extend(f'{offset:010d} 00000 n \n'.encode())
    output.extend(f'trailer << /Size {len(offsets)} /Root {catalog} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode());Path(destination).write_bytes(output)
    # The page is the paper; no white backdrop is painted into the content (viewers show it).
    return {'profile':'vector-pdf-2d-subset','pages':1,'objects':len(manifest['objects']),'embeddedFonts':len(fonts),'issues':sorted(set(issues)),'plot':plot_report(frame,True,False),
        'limitations':['Top-view projection on a content-fitted page; original layouts, clipping and plot style tables are not reproduced.']}
