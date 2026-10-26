"""Bounded, non-executing SVG geometry reader; external resources are never fetched."""
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from .binary import DwgError
from .geometry import IDENTITY, multiply, translate


NUMBER=r'[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?'
def numbers(value):return [float(v) for v in re.findall(NUMBER,value)]
def numeric(value,default=0.):
    found=re.match(NUMBER,str(value or ''));return float(found[0]) if found else default


def path_points(data):
    tokens=re.findall(r'[A-Za-z]|'+NUMBER,data);i=0;command=None;current=[0.,0.];start=current[:];paths=[];path=[]
    def append(point):
        nonlocal current
        current=point;path.append([*point,0.])
    while i<len(tokens):
        if tokens[i].isalpha():command=tokens[i];i+=1
        if command is None:raise DwgError('SVG_PATH_COMMAND_REQUIRED')
        op=command.upper();relative=command.islower()
        if op=='Z':
            if path and path[-1]!=path[0]:path.append(path[0][:])
            current=start[:];paths.append(path);path=[];command=None;continue
        counts={'M':2,'L':2,'H':1,'V':1,'C':6,'Q':4,'A':7}
        if op not in counts:raise DwgError('SVG_PATH_UNSUPPORTED: '+op)
        n=counts[op]
        if i+n>len(tokens) or any(t.isalpha() for t in tokens[i:i+n]):raise DwgError('SVG_PATH_TRUNCATED')
        args=list(map(float,tokens[i:i+n]));i+=n;old=current[:]
        def point(a,b):return [a+(old[0] if relative else 0),b+(old[1] if relative else 0)]
        if op=='M':
            if path:paths.append(path)
            path=[];append(point(*args));start=current[:];command='l' if relative else 'L'
        elif op=='L':append(point(*args))
        elif op=='H':append([args[0]+(old[0] if relative else 0),old[1]])
        elif op=='V':append([old[0],args[0]+(old[1] if relative else 0)])
        elif op in ('C','Q'):
            controls=[old,*[point(*args[k:k+2]) for k in range(0,n,2)]]
            steps=min(4096,max(8,math.ceil(sum(math.dist(a,b) for a,b in zip(controls,controls[1:]))/.5)))
            for step in range(1,steps+1):
                t=step/steps;work=[p[:] for p in controls]
                while len(work)>1:work=[[a[k]*(1-t)+b[k]*t for k in range(2)] for a,b in zip(work,work[1:])]
                append(work[0])
        else:
            rx,ry,angle,large,sweep,x,y=args;end=point(x,y);rx,ry=abs(rx),abs(ry)
            if not rx or not ry:append(end);continue
            if math.dist(old,end)<1e-12:continue
            if large not in (0.,1.) or sweep not in (0.,1.):raise DwgError('SVG_ARC_FLAGS_INVALID')
            phi=math.radians(angle%360);co,si=math.cos(phi),math.sin(phi)
            dx,dy=(old[0]-end[0])/2,(old[1]-end[1])/2;xp,yp=co*dx+si*dy,-si*dx+co*dy
            factor=math.sqrt(max(1.,xp*xp/(rx*rx)+yp*yp/(ry*ry)));rx*=factor;ry*=factor
            ratio=max(0.,(rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp)/(rx*rx*yp*yp+ry*ry*xp*xp))
            sign=-1 if bool(large)==bool(sweep) else 1;factor=sign*math.sqrt(ratio)
            cxp,cyp=factor*rx*yp/ry,-factor*ry*xp/rx
            cx=co*cxp-si*cyp+(old[0]+end[0])/2;cy=si*cxp+co*cyp+(old[1]+end[1])/2
            a=math.atan2((yp-cyp)/ry,(xp-cxp)/rx);b=math.atan2((-yp-cyp)/ry,(-xp-cxp)/rx)
            delta=(b-a)%(2*math.pi) if sweep else -((a-b)%(2*math.pi))
            steps=min(4096,max(8,math.ceil(abs(delta)*max(rx,ry)/.5)))
            for step in range(1,steps+1):
                t=a+delta*step/steps;append([cx+rx*math.cos(t)*co-ry*math.sin(t)*si,cy+rx*math.cos(t)*si+ry*math.sin(t)*co])
            current=end;path[-1]=[*end,0.]
        if sum(map(len,paths))+len(path)>200000:raise DwgError('SVG_PATH_LIMIT')
    if path:paths.append(path)
    return paths


def matrix(value):
    result=IDENTITY
    for name,args in re.findall(r'([A-Za-z]+)\s*\(([^)]*)\)',value):
        a=numbers(args);m=list(IDENTITY)
        if name=='matrix' and len(a)==6:m[0],m[4],m[1],m[5],m[3],m[7]=a
        elif name=='translate' and 1<=len(a)<=2:m[3],m[7]=a[0],a[1] if len(a)>1 else 0
        elif name=='scale' and 1<=len(a)<=2:m[0],m[5]=a[0],a[-1]
        elif name=='rotate' and len(a) in (1,3):
            c,s=math.cos(math.radians(a[0])),math.sin(math.radians(a[0]));m[0],m[1],m[4],m[5]=c,-s,s,c
            if len(a)==3:m=multiply(multiply(translate([a[1],a[2],0]),m),translate([-a[1],-a[2],0]))
        else:raise DwgError('SVG_TRANSFORM_UNSUPPORTED')
        result=multiply(result,m)
    return result


def read(path):
    data=Path(path).read_bytes()
    if len(data)>16*1024*1024 or b'<!DOCTYPE' in data.upper() or b'<!ENTITY' in data.upper():raise DwgError('SVG_XML_LIMIT_OR_ENTITY')
    try:root=ET.fromstring(data)
    except ET.ParseError as error:raise DwgError('SVG_XML_INVALID') from error
    if root.tag.rsplit('}',1)[-1]!='svg':raise DwgError('SVG_ROOT_INVALID')
    entities=[];issues=[];layers={'svg':{'id':'svg','name':'SVG'}}
    flip=list(IDENTITY);flip[5]=-1
    def emit(g,m,style,layer):
        entities.append({'id':'svg'+str(len(entities)),'handle':str(len(entities)),'layerId':layer,'matrix':list(m),
            'geometry':g,'style':style,'nativeType':g['kind'] if g else 'SVG_UNSUPPORTED','decodeStatus':'decoded' if g else 'unsupported','visible':True})
        if len(entities)>200000:raise DwgError('SVG_ENTITY_LIMIT')
    def visit(node,parent,inherited,layer,depth):
        if depth>64:raise DwgError('SVG_DEPTH_LIMIT')
        tag=node.tag.rsplit('}',1)[-1];a=node.attrib;style={**inherited,**a}
        for declaration in a.get('style','').split(';'):
            if ':' in declaration:
                key,value=declaration.split(':',1);style[key.strip()]=value.strip()
        if style.get('display')=='none' or style.get('visibility')=='hidden':return
        m=multiply(parent,matrix(a.get('transform','')))
        if tag=='g' and a.get('id'):
            layer=a['id'];layers.setdefault(layer,{'id':layer,'name':layer})
        def rgb(value):
            value=value.strip().lower();names={'black':0,'white':0xffffff,'red':0xff0000,'green':0x008000,'blue':255,'none':None}
            if value in names:return names[value]
            if re.fullmatch('#[0-9a-f]{3}',value):return int(''.join(c*2 for c in value[1:]),16)
            if re.fullmatch('#[0-9a-f]{6}',value):return int(value[1:],16)
            issues.append({'code':'SVG_COLOR_SUBSTITUTED','value':value[:80]});return 0
        paths=[]
        if tag=='line':paths=[[[numeric(a.get('x1')),numeric(a.get('y1')),0],[numeric(a.get('x2')),numeric(a.get('y2')),0]]]
        elif tag in ('polyline','polygon'):
            values=numbers(a.get('points',''));paths=[[[*values[i:i+2],0] for i in range(0,len(values)-1,2)]]
            if tag=='polygon' and paths[0]:paths[0].append(paths[0][0])
        elif tag=='rect':
            x,y,w,h=[numeric(a.get(k)) for k in ('x','y','width','height')];paths=[[[x,y,0],[x+w,y,0],[x+w,y+h,0],[x,y+h,0],[x,y,0]]]
            if a.get('rx') or a.get('ry'):issues.append({'code':'SVG_ROUNDED_RECT_UNSUPPORTED'})
        elif tag in ('circle','ellipse'):
            x,y=numeric(a.get('cx')),numeric(a.get('cy'));rx=numeric(a.get('r' if tag=='circle' else 'rx'));ry=rx if tag=='circle' else numeric(a.get('ry'))
            if rx>0 and ry>0:paths=[[[x+rx*math.cos(t*math.pi/64),y+ry*math.sin(t*math.pi/64),0] for t in range(129)]]
        elif tag=='path':
            try:paths=path_points(a.get('d',''))
            except DwgError as error:issues.append({'code':str(error)});emit(None,m,{},layer)
        elif tag=='text':
            if rgb(style.get('fill','black')) is None:return
            text=''.join(node.itertext());tm=multiply(m,translate([numeric(a.get('x')),numeric(a.get('y')),0]));invert=list(IDENTITY);invert[5]=-1;tm=multiply(tm,invert)
            emit({'kind':'TEXT','text':text,'insertion':[0,0,0],'height':numeric(style.get('font-size'),12.)*.7,'normal':[0,0,1]},tm,{'rgb':rgb(style.get('fill','black')) or 0},layer)
            entities[-1]['textStyle']={'fontName':style.get('font-family','Arial').split(',')[0],'widthFactor':1.}
            return
        elif tag not in ('svg','g','title','desc','metadata','defs'):
            issues.append({'code':'SVG_ELEMENT_UNSUPPORTED','tag':tag});emit(None,m,{},layer);return
        fill=rgb(style.get('fill','black'));stroke=rgb(style.get('stroke','none'))
        # Hide only an initial root-level full-canvas white paper rectangle.
        # Real white geometry and smaller masks remain part of the drawing.
        if tag=='rect' and depth==1 and not entities and fill==0xffffff and stroke is None and tuple(m)==tuple(flip):
            viewport=numbers(root.get('viewBox','')) or [0.,0.,numeric(root.get('width')),numeric(root.get('height'))]
            bounds=[numeric(a.get(k)) for k in ('x','y','width','height')]
            if len(viewport)==4 and min(viewport[2:])>0 and all(abs(x-y)<1e-7 for x,y in zip(bounds,viewport)):
                issues.append({'code':'SVG_PAPER_BACKDROP_HIDDEN'});return
        if fill is not None and tag!='line':
            rings=[p for p in paths if len(p)>2]
            if rings:emit({'kind':'HATCH','solid':True,'elevation':0.,'paths':[{'kind':'polyline','vertices':p,'flags':2,'bulges':[]} for p in rings]},m,{'rgb':fill},layer)
        if stroke is not None:
            for points in paths:
                emit({'kind':'LWPOLYLINE','vertices':points,'closed':False,'bulges':[]},m,{'rgb':stroke,'strokeWidth':numeric(style.get('stroke-width','1')),'linecap':style.get('stroke-linecap','butt'),'linejoin':style.get('stroke-linejoin','miter')},layer)
        if tag not in ('defs','metadata','title','desc'):
            for child in node:visit(child,m,style,layer,depth+1)
    visit(root,flip,{},'svg',0)
    return {'schemaVersion':'cad-scene-0.2','source':{'format':'SVG','name':Path(path).name},'units':{'unit':'drawing-unit','status':'SVG-user-coordinates'},
        'layers':list(layers.values()),'entities':entities,'issues':issues+[{'code':'SVG_SUBSET','details':'Paths tessellated; CSS, clipping, filters, external resources and advanced text are not preserved.'}],'complete':False}
