"""Offline partial SVG preview generated from native parameters and world matrices."""

import colorsys
import html
import json
import math
import re
from .geometry import multiply, ocs, translate, transform, cross, normalize
from .text_layout import layout


def number(v):
    return format(v,'.15g')


def color(style,paper=False):
    rgb = style.get('resolvedRgb',style.get('rgb'))
    if rgb is not None:
        return f'#{rgb & 0xFFFFFF:06x}'
    aci = style.get('resolvedAci',style.get('aci',7))
    if paper and aci==7:return '#000000'
    basic = ['#ffffff','#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ffffff','#808080','#c0c0c0']
    if 0<=aci<10:
        return basic[aci]
    if 10<=aci<250:
        hue, shade = divmod(aci-10,10)
        value = [1.,1.,0.65,0.65,0.5,0.5,0.3,0.3,0.15,0.15][shade]
        values = colorsys.hsv_to_rgb(hue/24,0.5 if shade%2 else 1.,value)
        return '#'+''.join(f'{round(c*255):02x}' for c in values)
    return '#c0c0c0'


def plain_text(text):
    # Preview only: native MTEXT remains intact in JSON; this is not font shaping.
    text = text.replace('\\P','\n').replace('\\~',' ').replace('%%d','°').replace('%%p','±').replace('%%c','⌀')
    text = re.sub(r'\\[A-Za-z][^;{}]*;','',text)
    text = re.sub(r'\\[LlOoKk]','',text)
    return text.replace('{','').replace('}','')


def preview(report, destination, paper=False, tolerance=1.):
    documents={doc['source']['sha256']:doc for doc in [report,*report.get('xrefDrawings',[])]}
    object_maps={key:{v['handle']:v for v in doc['objects']} for key,doc in documents.items()}
    layer_maps={key:{v['handle']:v for v in doc['layers']} for key,doc in documents.items()}
    fragments, points, omitted = [], [], {}
    text_issues={}

    def record_points(matrix, values):
        points.extend(transform(matrix,p)[:2] for p in values)

    for occurrence in report['occurrences']:
        if not occurrence['visible']:
            continue
        source=occurrence.get('sourceSha256',report['source']['sha256'])
        entity = object_maps[source][occurrence['entityHandle']]
        layers=layer_maps[occurrence.get('effectiveLayerSource',source)]
        if entity.get('decodeStatus')!='decoded':
            omitted[entity['nativeType']]=omitted.get(entity['nativeType'],0)+1
            continue
        g = entity.get('geometry')
        if not g or g['kind'] in ('INSERT','MINSERT'):
            if not g and entity['nativeType'] not in ('BLOCK','ENDBLK','SEQEND'):
                omitted[entity['nativeType']] = omitted.get(entity['nativeType'],0)+1
            continue
        kind, matrix = g['kind'],occurrence['worldMatrix']
        z = (g.get('center') or (g.get('vertices') or [[0,0,0]])[0])[2] if kind in ('CIRCLE','ARC','LWPOLYLINE','POLYLINE_2D','SOLID','TRACE') else g.get('elevation',0.)
        affine = [matrix[0],matrix[4],matrix[1],matrix[5],matrix[3]+matrix[2]*z,matrix[7]+matrix[6]*z]
        attributes = f'data-cad-entity-id="{entity["handle"]}" data-cad-occurrence="{html.escape(occurrence["occurrenceId"],quote=True)}" data-cad-layer="{html.escape(layers.get(occurrence["effectiveLayerHandle"],{}).get("name",""),quote=True)}"'
        stroke = color(occurrence['style'],paper)
        transform_attr = 'matrix('+ ' '.join(number(x) for x in affine)+')'
        common = f'{attributes} stroke="{stroke}" fill="none" stroke-width="1" vector-effect="non-scaling-stroke"'
        shape = None
        if kind=='LINE':
            a,b = transform(matrix,g['start']),transform(matrix,g['end'])
            points.extend([a[:2],b[:2]])
            shape=f'<path {common} d="M{number(a[0])} {number(a[1])}L{number(b[0])} {number(b[1])}"/>'
        elif kind in ('CIRCLE','ARC'):
            cx,cy,cz=g['center'];radius=g['radius']
            start=g.get('startAngle',0.);sweep=(g['endAngle']-start)%(2*math.pi) if kind=='ARC' else 2*math.pi
            samples=[[cx+radius*math.cos(start+sweep*i/72),cy+radius*math.sin(start+sweep*i/72),cz] for i in range(73)]
            record_points(matrix,samples)
            if kind=='CIRCLE':
                shape=f'<circle {common} transform="{transform_attr}" cx="{number(cx)}" cy="{number(cy)}" r="{number(radius)}"/>'
            else:
                a,b=samples[0],samples[-1]
                d=f'M{number(a[0])} {number(a[1])} A{number(radius)} {number(radius)} 0 {int(sweep>math.pi)} 1 {number(b[0])} {number(b[1])}'
                shape=f'<path {common} transform="{transform_attr}" d="{d}"/>'
        elif kind in ('LWPOLYLINE','POLYLINE_2D') and g.get('vertices'):
            if kind=='POLYLINE_2D' and (g.get('geometryAssemblyStatus')!='complete' or g.get('curveType') or g.get('flags',0)&6):
                omitted[kind]=omitted.get(kind,0)+1
                continue
            vertices=g['vertices'];d=f'M{number(vertices[0][0])} {number(vertices[0][1])}'
            record_points(matrix,vertices)
            n=len(vertices) if g['closed'] else len(vertices)-1
            for i in range(n):
                a,b=vertices[i],vertices[(i+1)%len(vertices)]
                bulge=g['bulges'][i] if i<len(g['bulges']) else 0.
                if bulge:
                    chord=math.dist(a[:2],b[:2]);radius=chord*(1+bulge*bulge)/(4*abs(bulge))
                    if chord==0:
                        continue
                    d+=f' A{number(radius)} {number(radius)} 0 {int(abs(bulge)>1)} {int(bulge>0)} {number(b[0])} {number(b[1])}'
                    # Extent sampling includes curved bulge, not just end vertices.
                    offset=chord*(1-bulge*bulge)/(4*bulge)
                    cx=(a[0]+b[0])/2-(b[1]-a[1])/chord*offset
                    cy=(a[1]+b[1])/2+(b[0]-a[0])/chord*offset
                    angle=math.atan2(a[1]-cy,a[0]-cx);sweep=4*math.atan(bulge)
                    record_points(matrix,[[cx+radius*math.cos(angle+sweep*k/32),cy+radius*math.sin(angle+sweep*k/32),a[2]] for k in range(33)])
                else:
                    d+=f' L{number(b[0])} {number(b[1])}'
            if g['closed']:
                d+=' Z'
            if g.get('constantWidth',0)>0:
                common=common.replace('stroke-width="1" vector-effect="non-scaling-stroke"',f'stroke-width="{number(g["constantWidth"])}"')
            shape=f'<path {common} transform="{transform_attr}" d="{d}"/>'
        elif kind=='HATCH':
            if not g['solid'] or g['gradient'] or g['hatchStyle']!=0:
                omitted[kind]=omitted.get(kind,0)+1
                continue
            commands=[];supported=True
            for path in g['paths']:
                if path['kind']=='polyline':
                    if any(path['bulges']):supported=False;break
                    vertices=path['vertices']
                    record_points(matrix,vertices)
                    if vertices:commands.append('M'+' L'.join(f'{number(p[0])} {number(p[1])}' for p in vertices)+' Z')
                else:
                    for i,edge in enumerate(path['segments']):
                        if edge['kind']!='LINE':supported=False;break
                        a,b=edge['start'],edge['end']
                        record_points(matrix,[[*a,g['elevation']],[*b,g['elevation']]])
                        commands.append(('M'+number(a[0])+' '+number(a[1])+' ' if i==0 else '')+'L'+number(b[0])+' '+number(b[1]))
                    commands.append('Z')
            if not supported:
                omitted[kind]=omitted.get(kind,0)+1
                continue
            shape=f'<path {attributes} transform="{transform_attr}" fill="{stroke}" fill-rule="evenodd" d="{" ".join(commands)}"/>'
        elif kind in ('SOLID','TRACE'):
            vertices=[g['vertices'][i] for i in (0,1,3,2)]
            record_points(matrix,vertices)
            d='M'+' L'.join(f'{number(p[0])} {number(p[1])}' for p in vertices)+' Z'
            shape=f'<path {attributes} fill="{stroke}" transform="{transform_attr}" d="{d}"/>'
        elif kind in ('TEXT','ATTRIB','ATTDEF','MTEXT'):
            insertion=g['insertion']
            if kind!='MTEXT' and (g.get('horizontalAlign',0) or g.get('verticalAlign',0)):
                insertion=g.get('alignmentPoint',insertion)
            if kind=='MTEXT':
                x=normalize(g['xAxis']);normal=normalize(g['normal']);y=normalize(cross(normal,x))
                orientation=(x[0],y[0],normal[0],0.,x[1],y[1],normal[1],0.,x[2],y[2],normal[2],0.,0.,0.,0.,1.)
            else:
                c,s=math.cos(g.get('rotation',0.)),math.sin(g.get('rotation',0.))
                orientation=(c,-s,0.,0.,s,c,0.,0.,0.,0.,1.,0.,0.,0.,0.,1.)
            tm=multiply(multiply(matrix,translate(insertion)),orientation)
            at=[tm[0],tm[4],-tm[1],-tm[5],tm[3],tm[7]]
            text_layout=layout(g,object_maps[source].get(entity.get('styleHandle'),{}))
            for code in text_layout['issues']:text_issues[code]=text_issues.get(code,0)+1
            spans=[]
            for line in text_layout['lines']:
                for char in line:
                    family=html.escape(char['family'],quote=True)
                    spans.append(f'<tspan x="{number(char["x"])}" y="{number(-char["y"])}" font-family="{family}" font-size="{number(char["fontSize"])}" font-weight="{700 if char["bold"] else 400}" font-style="{"italic" if char["italic"] else "normal"}" textLength="{number(char["glyphAdvance"]/char["tracking"])}" lengthAdjust="spacingAndGlyphs">{html.escape(char["char"])}</tspan>')
            shape=f'<text {attributes} data-render-status="font-metrics-layout" data-font-status="{text_layout["fontStatus"]}" fill="{stroke}" transform="matrix({" ".join(number(x) for x in at)})">{"".join(spans)}</text>'
            for line in text_layout['lines']:
                for char in line:
                    record_points(tm,[[char['x'],char['y']-char['height']*.3,0.],[char['x']+char['advance'],char['y']+char['height'],0.]])
        elif kind=='POINT':
            p=transform(matrix,g['point']);points.append(p[:2]);shape=f'<circle {attributes} fill="{stroke}" cx="{number(p[0])}" cy="{number(p[1])}" r="1"/>'
        elif kind in ('ELLIPSE','MESH'):
            from .scene import primitive
            p=primitive({'id':entity['handle'],'geometry':g,'matrix':matrix},tolerance)
            shapes=[]
            for path in p['paths']:
                points.extend(v[:2] for v in path)
                shapes.append(f'<path {common} d="M'+ ' L'.join(f'{number(v[0])} {number(v[1])}' for v in path)+'"/>')
            for path in p['fills']:
                points.extend(v[:2] for v in path)
                shapes.append(f'<path {attributes} fill="{stroke}" d="M'+ ' L'.join(f'{number(v[0])} {number(v[1])}' for v in path)+' Z"/>')
            shape=''.join(shapes)
        else:
            omitted[kind]=omitted.get(kind,0)+1
        if shape:
            fragments.append(shape)
    if not points:
        points=[[0.,0.],[100.,100.]]
    xmin,ymin=min(p[0] for p in points),min(p[1] for p in points)
    xmax,ymax=max(p[0] for p in points),max(p[1] for p in points)
    margin=max(xmax-xmin,ymax-ymin,1.)*.02
    box=[xmin-margin,-ymax-margin,max(xmax-xmin,1.)+2*margin,max(ymax-ymin,1.)+2*margin]
    metadata={'sourceSha256':report['source']['sha256'],'engineBuild':report['engineBuild'],'complete':False,'autocadComparisonVerified':False,'omittedVisibleOccurrences':omitted,'textIssues':text_issues,'limitations':report['limitations']}
    background='#ffffff' if paper else '#1e1e1e'
    document=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(number(v) for v in box)}" width="1600" height="1000"><title>Partial CAD preview — independent parity not verified</title><metadata>{html.escape(json.dumps(metadata))}</metadata><rect x="{number(box[0])}" y="{number(box[1])}" width="{number(box[2])}" height="{number(box[3])}" fill="{background}"/><g transform="scale(1,-1)">'+''.join(fragments)+'</g></svg>'
    destination.write_text(document,encoding='utf-8')
    return {'renderedShapes':len(fragments),'omittedVisibleOccurrences':omitted,'textIssues':text_issues,'complete':False,'viewBox':box}
