"""Original SVG/PDF vector writers over the same bounded CADVIEW display list."""
import base64
import html
import json
import struct
import zlib
from pathlib import Path
from .geometry import transform
from .svg import color
from .text_layout import font
from .view import build_view
from .stroke import width as stroke_width,millimetres

def analytic_paths(scene,tolerance):
    from .curve_export import commands
    patterns={p['id']:p for p in scene.get('linetypes',[])};result={}
    for entity in scene['entities']:
        pattern=patterns.get(entity.get('sourceId','')+':'+str(entity.get('style',{}).get('resolvedLinetypeHandle')))
        if pattern and pattern.get('dashes'):continue
        path=commands(entity,tolerance)
        if path:result[entity['id']]=path
    return result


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


def svg(scene,destination,tolerance=1.,paper=True):
    manifest,objects,texts,bounds=display(scene,tolerance);x,y,X,Y=bounds
    fragments=[];font_css={};issues=[issue for item in texts for issue in item['layout']['issues']];analytic=analytic_paths(scene,tolerance);emitted=set()
    for item,vertices in objects:
        rgb=color(item['style'],paper)
        pairs=list(zip(vertices[::2],vertices[1::2])) if item['kind']=='LineSegments' else list(zip(vertices,vertices[1:]))
        d=' '.join(f'M{a[0]:.12g},{-a[1]:.12g} L{b[0]:.12g},{-b[1]:.12g}' for a,b in pairs)
        if item['kind'] in ('Line','LineSegments') and item['entityId'] in analytic:
            if item['entityId'] in emitted:continue
            emitted.add(item['entityId']);d=' '.join(op+' '.join(f'{p[0]:.12g},{-p[1]:.12g}' for p in points) for op,points in analytic[item['entityId']])
        identity=f'data-cad-layer="{html.escape(item["layerId"],quote=True)}" data-cad-entity-id="{html.escape(item["entityId"],quote=True)}"'
        if item['kind'] in ('Fill','Triangles'):
            polygons=[vertices[i:i+3] for i in range(0,len(vertices),3)] if item['kind']=='Triangles' else [vertices]
            d=' '.join('M'+' L'.join(f'{p[0]:.12g},{-p[1]:.12g}' for p in polygon)+' Z' for polygon in polygons)
            fragments.append(f'<path {identity} d="{d}" fill="{rgb}"/>')
        else:
            style=item['style'];effect='' if 'strokeWidth' in style else ' vector-effect="non-scaling-stroke"'
            cap=style.get('linecap','butt');cap=cap if cap in ('butt','round','square') else 'butt'
            join=style.get('linejoin','miter');join=join if join in ('miter','round','bevel') else 'miter'
            fragments.append(f'<path {identity} d="{d}" fill="none" stroke="{rgb}" stroke-width="{stroke_width(style):.12g}" stroke-linecap="{cap}" stroke-linejoin="{join}"{effect}/>')
    for item in texts:
        m=item['matrix'];rgb=color(item['style'],paper)
        for line in item['layout']['lines']:
            for c in line:
                face,_,_=font(c['family'],c['bold'],c['italic'])
                family='sans-serif'
                if face and not face.embeddingFlags&2:
                    family='cad'+face.sha256[:12]
                    if family not in font_css:font_css[family]=f'@font-face{{font-family:{family};src:url(data:font/ttf;base64,{base64.b64encode(face.data).decode()})}}'
                else:issues.append('FONT_NOT_EMBEDDED')
                p=transform(m,[c['x'],c['y'],0]);w=c['widthFactor']
                affine=[m[0]*w,-m[4]*w,-m[1],m[5],p[0],-p[1]]
                fragments.append(f'<text transform="matrix({" ".join(format(a,".12g") for a in affine)})" font-family="{family}" font-size="{c["fontSize"]:.12g}" fill="{rgb}">{html.escape(c["char"])}</text>')
    width,height=max(X-x,1.),max(Y-y,1.)
    Path(destination).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {-Y} {width} {height}"><metadata>{html.escape(json.dumps({"complete":False,"unsupported":manifest["metrics"]["unsupportedTypes"]}))}</metadata><style>{"".join(font_css.values())}</style>{"".join(fragments)}</svg>',encoding='utf-8')
    return {'profile':'static-2d-subset','objects':len(objects),'textRuns':len(texts),'issues':sorted(set(issues)),
        'limitations':['Top-view projection; complete plot layouts, clipping and native replay are not preserved.']}


def pdf(scene,destination,tolerance=1.):
    manifest,objects,texts,bounds=display(scene,tolerance)
    x,y,X,Y=bounds;scale=min(1150/max(X-x,1.),802/max(Y-y,1.));ox,oy=20-x*scale,20-y*scale
    # Fit the page to the actual displayed drawing rather than a fixed A2
    # sheet whose unused aspect ratio can dwarf a narrow drawing.
    page_width=(X-x)*scale+40;page_height=(Y-y)*scale+40
    contents=[];fonts={};issues=[issue for item in texts for issue in item['layout']['issues']];objects_pdf=[];analytic=analytic_paths(scene,tolerance);emitted=set()
    def add(data):objects_pdf.append(data.encode() if isinstance(data,str) else data);return len(objects_pdf)
    def stream(data,extra=''):
        compressed=zlib.compress(data)
        return b'<< /Length '+str(len(compressed)).encode()+b' /Filter /FlateDecode '+extra.encode()+b' >>\nstream\n'+compressed+b'\nendstream'
    def point(p):return pdf_number(p[0]*scale+ox)+' '+pdf_number(p[1]*scale+oy)
    for item,vertices in objects:
        rgb=int(color(item['style'],True)[1:],16);channels=' '.join(f'{((rgb>>k)&255)/255:.5g}' for k in (16,8,0))
        if item['kind'] in ('Fill','Triangles'):
            polygons=[vertices[i:i+3] for i in range(0,len(vertices),3)] if item['kind']=='Triangles' else [vertices]
            contents.append(channels+' rg\n'+' '.join(point(polygon[0])+' m '+' '.join(point(p)+' l' for p in polygon[1:])+' h' for polygon in polygons)+' f')
        else:
            pairs=zip(vertices[::2],vertices[1::2]) if item['kind']=='LineSegments' else zip(vertices,vertices[1:])
            style=item['style'];weight=float(style['strokeWidth'])*scale if 'strokeWidth' in style else millimetres(style)*72/25.4
            path=' '.join(point(a)+' m '+point(b)+' l' for a,b in pairs)
            if item['entityId'] in analytic:
                if item['entityId'] in emitted:continue
                emitted.add(item['entityId']);path=' '.join(' '.join(point(p) for p in points)+' '+{'M':'m','L':'l','C':'c','Z':'h'}[op] for op,points in analytic[item['entityId']])
            contents.append(channels+' RG '+pdf_number(weight)+' w '+str({'butt':0,'round':1,'square':2}.get(style.get('linecap'),0))+' J '+str({'miter':0,'round':1,'bevel':2}.get(style.get('linejoin'),0))+' j\n'+path+' S')
    for item in texts:
        m=item['matrix'];rgb=int(color(item['style'],True)[1:],16)
        contents.append(' '.join(f'{((rgb>>k)&255)/255:.5g}' for k in (16,8,0))+' rg')
        for line in item['layout']['lines']:
            for c in line:
                face,_,_=font(c['family'],c['bold'],c['italic'])
                if not face or face.embeddingFlags&2:issues.append('FONT_NOT_EMBEDDABLE');continue
                key=face.sha256
                if key not in fonts:fonts[key]={'name':'F'+str(len(fonts)),'face':face,'chars':{}}
                entry=fonts[key];gid=face.glyph(ord(c['char']));entry['chars'][gid]=c['char']
                if gid==0:issues.append('MISSING_GLYPH')
                p=transform(m,[c['x'],c['y'],0]);w=c['widthFactor']
                matrix=[scale*m[0]*w,scale*m[4]*w,scale*m[1],scale*m[5],p[0]*scale+ox,p[1]*scale+oy]
                contents.append(f'BT /{entry["name"]} '+pdf_number(c['fontSize'])+' Tf '+ ' '.join(pdf_number(v) for v in matrix)+f' Tm <{gid:04X}> Tj ET')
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
    objects_pdf[catalog-1]=f'<< /Type /Catalog /Pages {pages} 0 R >>'.encode()
    objects_pdf[pages-1]=f'<< /Type /Pages /Kids [{page} 0 R] /Count 1 >>'.encode()
    objects_pdf[page-1]=f'<< /Type /Page /Parent {pages} 0 R /MediaBox [0 0 {page_width:.8g} {page_height:.8g}] /Resources << /Font << {" ".join(resources)} >> >> /Contents {content} 0 R >>'.encode()
    output=bytearray(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');offsets=[0]
    for i,data in enumerate(objects_pdf,1):offsets.append(len(output));output.extend(f'{i} 0 obj\n'.encode()+data+b'\nendobj\n')
    xref=len(output);output.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode())
    for offset in offsets[1:]:output.extend(f'{offset:010d} 00000 n \n'.encode())
    output.extend(f'trailer << /Size {len(offsets)} /Root {catalog} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode());Path(destination).write_bytes(output)
    return {'profile':'vector-pdf-2d-subset','pages':1,'objects':len(objects),'embeddedFonts':len(fonts),'issues':sorted(set(issues)),
        'limitations':['Top-view projection on a content-fitted page; original layouts, clipping and plot styles are not reproduced.']}
