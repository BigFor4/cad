"""Bounded, non-executing SVG geometry reader; external resources are never fetched.

Viewport (viewBox, width/height units, preserveAspectRatio), nested transforms,
use/defs/symbol, a CSS subset (type/class/id/descendant selectors, !important),
presentation-attribute inheritance, the full path grammar, fill rules, dashes,
opacity and basic text placement are interpreted. Scripts never run.
"""
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from .binary import DwgError
from .pdf_input import system_advance
from .geometry import IDENTITY, multiply, translate, transform


NUMBER=r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?'
NUM=re.compile(r'[\s,]*('+NUMBER+')')
FLAG=re.compile(r'[\s,]*([01])')
COMMAND=re.compile(r'[\s,]*([MmZzLlHhVvCcSsQqTtAa])')
COUNTS={'M':2,'L':2,'H':1,'V':1,'C':6,'S':4,'Q':4,'T':2,'A':7}
UNITS={'px':1.,'':1.,'mm':96/25.4,'cm':96/2.54,'in':96.,'pt':4/3,'pc':16.,'q':96/101.6}
INHERITED={'fill','fill-opacity','fill-rule','stroke','stroke-width','stroke-opacity','stroke-linecap','stroke-linejoin','stroke-dasharray','stroke-dashoffset',
    'stroke-miterlimit','color','font-family','font-size','font-weight','font-style','text-anchor','dominant-baseline','visibility','letter-spacing','clip-rule'}
PROPERTIES=INHERITED|{'opacity','display','vector-effect','stop-color','stop-opacity','clip-path','mask','filter','marker-start','marker-mid','marker-end','alignment-baseline'}
NAMED=dict(item.split(':') for item in ('aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff '
    'blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff '
    'darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 '
    'darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 '
    'deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc '
    'ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 grey:808080 green:008000 greenyellow:adff2f honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 '
    'khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 '
    'lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de '
    'lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db '
    'mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 '
    'moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 '
    'paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 '
    'rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd '
    'slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 '
    'white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32').split())


def numbers(value):return [float(v) for v in re.findall(NUMBER,value or '')]
def numeric(value,default=0.):
    found=re.match(r'\s*('+NUMBER+')',str(value or ''));return float(found[1]) if found else default


def length(value,reference=100.,font=16.,default=0.):
    """CSS length in user units (px); percentages use the given reference length."""
    found=re.match(r'\s*('+NUMBER+r')\s*([a-zA-Z%]*)',str(value or ''))
    if not found:return default
    amount,unit=float(found[1]),found[2].lower()
    if unit=='%':return amount*reference/100
    if unit=='em':return amount*font
    if unit=='ex':return amount*font/2
    return amount*UNITS.get(unit,1.)


# ------------------------------------------------------------------ paths
def segments(data):
    """Parse path data into (command, args); stop at the first error as browsers do."""
    position=0;command=None;out=[];text=data or ''
    while True:
        m=COMMAND.match(text,position)
        if m:
            command=m[1];position=m.end()
            if command in 'Zz':out.append((command,[]));command=None
            continue
        if not text[position:].strip(' \t\r\n,'):return out,None
        if command is None:return out,'SVG_PATH_COMMAND_REQUIRED'
        args=[]
        for i in range(COUNTS[command.upper()]):
            m=(FLAG if command in 'Aa' and i in (3,4) else NUM).match(text,position)
            if not m:return out,'SVG_PATH_TRUNCATED'
            args.append(float(m[1]));position=m.end()
        out.append((command,args))
        if command in 'Mm':command='l' if command=='m' else 'L'
        if len(out)>400000:raise DwgError('SVG_PATH_LIMIT')


def flatten_cubic(points,a,b,c,d,tolerance):
    ex,ey=abs(a[0]-2*b[0]+c[0])+abs(b[0]-2*c[0]+d[0]),abs(a[1]-2*b[1]+c[1])+abs(b[1]-2*c[1]+d[1])
    steps=max(1,min(1024,math.ceil(math.sqrt(.75*math.hypot(ex,ey)/tolerance))))
    for i in range(1,steps+1):
        t=i/steps;s=1-t;k=(s*s*s,3*s*s*t,3*s*t*t,t*t*t)
        points.append([k[0]*a[0]+k[1]*b[0]+k[2]*c[0]+k[3]*d[0],k[0]*a[1]+k[1]*b[1]+k[2]*c[1]+k[3]*d[1]])


def flatten_arc(points,start,rx,ry,angle,large,sweep,end,tolerance):
    rx,ry=abs(rx),abs(ry)
    if not rx or not ry:points.append(list(end));return
    if math.dist(start,end)<1e-12:return
    phi=math.radians(angle%360);co,si=math.cos(phi),math.sin(phi)
    dx,dy=(start[0]-end[0])/2,(start[1]-end[1])/2;xp,yp=co*dx+si*dy,-si*dx+co*dy
    factor=math.sqrt(max(1.,xp*xp/(rx*rx)+yp*yp/(ry*ry)));rx*=factor;ry*=factor
    ratio=max(0.,(rx*rx*ry*ry-rx*rx*yp*yp-ry*ry*xp*xp)/(rx*rx*yp*yp+ry*ry*xp*xp))
    sign=-1 if bool(large)==bool(sweep) else 1;factor=sign*math.sqrt(ratio)
    cxp,cyp=factor*rx*yp/ry,-factor*ry*xp/rx
    cx=co*cxp-si*cyp+(start[0]+end[0])/2;cy=si*cxp+co*cyp+(start[1]+end[1])/2
    a=math.atan2((yp-cyp)/ry,(xp-cxp)/rx);b=math.atan2((-yp-cyp)/ry,(-xp-cxp)/rx)
    delta=(b-a)%(2*math.pi) if sweep else -((a-b)%(2*math.pi))
    step=2*math.acos(max(-1.,min(1.,1-tolerance/max(rx,ry))));steps=min(4096,max(4,math.ceil(abs(delta)/max(step,1e-3))))
    for i in range(1,steps):
        t=a+delta*i/steps;points.append([cx+rx*math.cos(t)*co-ry*math.sin(t)*si,cy+rx*math.cos(t)*si+ry*math.sin(t)*co])
    points.append(list(end))


def subpaths(data,tolerance=.05):
    """Path data to [{'points','closed'}] in local units, plus a parse issue code."""
    parsed,problem=segments(data);paths=[];current=[0.,0.];start=[0.,0.];path=None;control=None;previous=None
    for command,args in parsed:
        op=command.upper();relative=command.islower();ox,oy=current if relative else (0.,0.)
        def at(i):return [args[i]+ox,args[i+1]+oy]
        if op=='M':path={'points':[at(0)],'closed':False};paths.append(path);current=start=path['points'][0];control=None;previous=op;continue
        if op=='Z':
            if path and len(path['points'])>1:path['closed']=True
            current=start;path=None;control=None;previous=op;continue
        if path is None:path={'points':[list(start)],'closed':False};paths.append(path)
        points=path['points']
        if op=='L':points.append(at(0))
        elif op=='H':points.append([args[0]+ox,current[1]])
        elif op=='V':points.append([current[0],args[0]+oy])
        elif op in ('C','S'):
            first=at(0) if op=='C' else ([2*current[0]-control[0],2*current[1]-control[1]] if previous in ('C','S') and control else list(current))
            second,end=(at(2),at(4)) if op=='C' else (at(0),at(2))
            flatten_cubic(points,current,first,second,end,tolerance);control=second
        elif op in ('Q','T'):
            middle=at(0) if op=='Q' else ([2*current[0]-control[0],2*current[1]-control[1]] if previous in ('Q','T') and control else list(current))
            end=at(2) if op=='Q' else at(0)
            flatten_cubic(points,current,[current[0]+2/3*(middle[0]-current[0]),current[1]+2/3*(middle[1]-current[1])],[end[0]+2/3*(middle[0]-end[0]),end[1]+2/3*(middle[1]-end[1])],end,tolerance);control=middle
        else:flatten_arc(points,current,args[0],args[1],args[2],args[3],args[4],at(5),tolerance)
        if op not in ('C','S','Q','T'):control=None
        current=points[-1];previous=op
        if sum(len(p['points']) for p in paths)>400000:raise DwgError('SVG_PATH_LIMIT')
    return [p for p in paths if len(p['points'])>1 or p['closed']],problem


def path_points(data,tolerance=.05):
    """Compatibility helper: tessellated subpaths as [x, y, 0] point lists."""
    paths,problem=subpaths(data,tolerance)
    if problem:raise DwgError(problem)
    return [[[*p,0.] for p in (s['points']+[s['points'][0]] if s['closed'] and s['points'][0]!=s['points'][-1] else s['points'])] for s in paths]


def ellipse_points(cx,cy,rx,ry,tolerance):
    steps=max(16,min(4096,math.ceil(2*math.pi/max(2*math.acos(max(-1.,min(1.,1-tolerance/max(rx,ry,1e-12)))),1e-3))))
    return [[cx+rx*math.cos(2*math.pi*i/steps),cy+ry*math.sin(2*math.pi*i/steps)] for i in range(steps)]


def matrix(value):
    result=IDENTITY
    for label,args in re.findall(r'([A-Za-z]+)\s*\(([^)]*)\)',value or ''):
        a=numbers(args);m=list(IDENTITY)
        if label=='matrix' and len(a)==6:m[0],m[4],m[1],m[5],m[3],m[7]=a
        elif label=='translate' and 1<=len(a)<=2:m[3],m[7]=a[0],(a[1] if len(a)>1 else 0)
        elif label=='scale' and 1<=len(a)<=2:m[0],m[5]=a[0],a[-1]
        elif label=='rotate' and len(a) in (1,3):
            c,s=math.cos(math.radians(a[0])),math.sin(math.radians(a[0]));m[0],m[1],m[4],m[5]=c,-s,s,c
            if len(a)==3:m=multiply(multiply(translate([a[1],a[2],0]),m),translate([-a[1],-a[2],0]))
        elif label=='skewX' and len(a)==1:m[1]=math.tan(math.radians(a[0]))
        elif label=='skewY' and len(a)==1:m[4]=math.tan(math.radians(a[0]))
        else:raise DwgError('SVG_TRANSFORM_UNSUPPORTED')
        result=multiply(result,m)
    return result


def viewbox(box,width,height,aspect):
    """viewBox -> viewport matrix honouring preserveAspectRatio."""
    x,y,w,h=box;sx,sy=width/w,height/h;parts=(aspect or 'xMidYMid meet').split()
    align=parts[0] if parts else 'xMidYMid';slice_=len(parts)>1 and parts[1]=='slice'
    if align!='none':
        sx=sy=max(sx,sy) if slice_ else min(sx,sy)
    tx,ty=-x*sx,-y*sy
    if align!='none':
        tx+={'xMin':0.,'xMid':.5,'xMax':1.}.get(align[:4],.5)*(width-w*sx);ty+={'YMin':0.,'YMid':.5,'YMax':1.}.get(align[4:],.5)*(height-h*sy)
    m=list(IDENTITY);m[0],m[5],m[3],m[7]=sx,sy,tx,ty;return tuple(m)


def crossing_free(rings,limit=6000):
    """True when no two ring edges properly cross (bounded; large inputs count as crossing)."""
    edges=[(r[i-1],r[i]) for r in rings for i in range(len(r)) if r[i-1]!=r[i]]
    if len(edges)>limit:return False
    edges.sort(key=lambda e:min(e[0][0],e[1][0]))
    def side(p,q,r):v=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);return 0 if abs(v)<=1e-12*(abs(q[0]-p[0])+abs(q[1]-p[1]))*(abs(r[0]-p[0])+abs(r[1]-p[1])) else (1 if v>0 else -1)
    for i,(p,q) in enumerate(edges):
        right=max(p[0],q[0]);low,high=min(p[1],q[1]),max(p[1],q[1])
        for r,t in edges[i+1:]:
            if min(r[0],t[0])>right:break
            if max(r[1],t[1])<low or min(r[1],t[1])>high or {tuple(p),tuple(q)}&{tuple(r),tuple(t)}:continue
            a,b,c,d=side(p,q,r),side(p,q,t),side(r,t,p),side(r,t,q)
            if a*b<0 and c*d<0:return False
            if 0 in (a,b,c,d) and (a!=b or c!=d) and not (a==b==0):return False
    return True


# ------------------------------------------------------------------ CSS subset
def stylesheet(text):
    rules=[];text=re.sub(r'/\*.*?\*/','',text,flags=re.S)
    text=re.sub(r'@[a-zA-Z-]+[^{;]*(;|\{(?:[^{}]|\{[^{}]*\})*\})','',text)
    for order,(selectors,body) in enumerate(re.findall(r'([^{}]+)\{([^{}]*)\}',text)):
        declarations=declarations_of(body)
        for selector in selectors.split(','):
            parsed=selector_of(selector.strip())
            if parsed:rules.append((parsed,specificity(parsed),order,declarations))
    return rules


def declarations_of(body):
    out={}
    for item in body.split(';'):
        if ':' in item:
            key,value=item.split(':',1);important='!important' in value
            out[key.strip().lower()]=(value.replace('!important','').strip(),important)
    return out


def selector_of(text):
    """[(combinator, compound)] with compound=(tag, id, classes); None if unsupported."""
    if not text or re.search(r'[:\[\]~+]',text.replace('>',' > ')) and not re.fullmatch(r'[^\[]*',text) or ':' in text:return None
    out=[];combinator=' '
    for token in re.findall(r'>|[^\s>]+',text):
        if token=='>':combinator='>';continue
        m=re.fullmatch(r'(\*|[A-Za-z][\w-]*)?((?:[.#][\w-]+)*)',token)
        if not m:return None
        ids=re.findall(r'#([\w-]+)',m[2]);classes=re.findall(r'\.([\w-]+)',m[2])
        out.append((combinator,(None if m[1] in (None,'*') else m[1],ids[0] if ids else None,frozenset(classes))));combinator=' '
    return out or None


def specificity(selector):
    return (sum(1 for _,c in selector if c[1]),sum(len(c[2]) for _,c in selector),sum(1 for _,c in selector if c[0]))


def matches(selector,chain):
    """chain: [(tag, id, classes)] from root to the element."""
    def compound(c,item):return (c[0] is None or c[0]==item[0]) and (c[1] is None or c[1]==item[1]) and c[2]<=item[2]
    def visit(si,ci):
        combinator,c=selector[si]
        if not compound(c,chain[ci]):return False
        if si==0:return True
        if combinator=='>':return ci>0 and visit(si-1,ci-1)
        return any(visit(si-1,k) for k in range(ci-1,-1,-1))
    return visit(len(selector)-1,len(chain)-1)


# ------------------------------------------------------------------ colour
def parse_color(value,current=0):
    """Return (rgb or None, alpha) for a CSS colour; ('url', id, fallback) for paint servers."""
    value=(value or '').strip()
    low=value.lower()
    if low in ('','none','transparent'):return None,0. if low=='transparent' else 1.
    if low.startswith('url('):
        m=re.match(r'url\(\s*[\'"]?#([^)\'"]+)[\'"]?\s*\)\s*(.*)',value)
        return ('url',m[1] if m else '',m[2] if m else ''),1.
    if low=='currentcolor':return current,1.
    if low in NAMED:return int(NAMED[low],16),1.
    m=re.fullmatch(r'#([0-9a-f]{3,8})',low)
    if m and len(m[1]) in (3,4,6,8):
        digits=m[1] if len(m[1])>4 else ''.join(c*2 for c in m[1])
        return int(digits[:6],16),(int(digits[6:8],16)/255 if len(digits)==8 else 1.)
    m=re.fullmatch(r'(rgba?|hsla?)\(([^)]*)\)',low)
    if m:
        parts=[p for p in re.split(r'[\s,/]+',m[2].strip()) if p]
        if len(parts)>=3:
            def channel(p,scale):return float(p[:-1])/100*scale if p.endswith('%') else float(p)
            alpha=channel(parts[3],1.) if len(parts)>3 else 1.
            if m[1].startswith('rgb'):rgb=[max(0,min(255,round(channel(p,255)))) for p in parts[:3]]
            else:
                import colorsys
                h=float(re.sub('deg$','',parts[0]))/360%1;s=channel(parts[1],1.);l=channel(parts[2],1.)
                rgb=[round(v*255) for v in colorsys.hls_to_rgb(h,l,s)]
            return (rgb[0]<<16)|(rgb[1]<<8)|rgb[2],max(0.,min(1.,alpha))
    return 'invalid',1.


# ------------------------------------------------------------------ reader
def read(path):
    data=Path(path).read_bytes()
    upper=data.upper()
    if len(data)>64*1024*1024 or b'<!ENTITY' in upper:raise DwgError('SVG_XML_LIMIT_OR_ENTITY')
    doctype=re.search(rb'<!DOCTYPE[^>\[]*(\[)?',data,re.I)
    if doctype and doctype[1]:raise DwgError('SVG_XML_LIMIT_OR_ENTITY')
    try:root=ET.fromstring(data)
    except ET.ParseError as error:raise DwgError('SVG_XML_INVALID') from error
    if root.tag.rsplit('}',1)[-1]!='svg':raise DwgError('SVG_ROOT_INVALID')
    document,present=embedded(root)
    if document is None:return Reader(root,Path(path).name).read()
    from .embedded_scene import merge
    emitted=document['emitted']
    consumed={key for key,value in present.items() if key in emitted and (emitted[key] is None or emitted[key]==value)}
    # Our own export: untagged or edited elements are read in the drawing frame it was written in.
    parsed=Reader(root,Path(path).name,consumed,True).read()
    return merge(document,present,parsed,'SVG')


def element_signature(node):
    """Same per-element signature the CAD Native SVG writer fingerprints."""
    if local(node.tag)=='text':
        return '|'.join(('text',node.get('transform',''),node.get('fill',''),''.join(node.itertext())))
    return '|'.join(('path',node.get('d',''),node.get('fill',''),node.get('stroke',''),node.get('stroke-width','') if node.get('stroke','none')!='none' else ''))


def embedded(root):
    """Embedded CAD scene of a CAD Native export and fingerprints of its tagged elements."""
    import base64,binascii
    from .embedded_scene import unpack,fingerprint
    node=next((n for n in root.iter() if local(n.tag)=='metadata' and n.get('id')=='cad-native-scene'),None)
    if node is None or not (node.text or '').strip():return None,{}
    try:raw=base64.b64decode(''.join(node.text.split()),validate=True)
    except (binascii.Error,ValueError):return None,{}
    document=unpack(raw)
    if document is None:return None,{}
    groups={}
    for item in root.iter():
        key=item.get('data-cad-entity-id')
        if key is not None and local(item.tag) in ('path','text'):groups.setdefault(key,[]).append(element_signature(item))
    return document,{key:fingerprint(values) for key,values in groups.items()}


def local(tag):return tag.rsplit('}',1)[-1] if isinstance(tag,str) else ''


class Reader:
    def __init__(self,root,source,skip=(),drawing_frame=False):
        self.root=root;self.source=source;self.entities=[];self.counts={};self.layers={'svg':{'id':'svg','name':'SVG'}};self.linetypes={}
        self.skip=set(skip);self.drawing_frame=drawing_frame
        self.ids={};self.visits=0
        for node in root.iter():
            if node.get('id'):self.ids.setdefault(node.get('id'),node)
        self.rules=[];order=0
        for node in root.iter():
            if local(node.tag)=='style' and (node.get('type') or 'text/css')=='text/css':
                for rule in stylesheet(''.join(node.itertext())):self.rules.append((rule[0],rule[1],order,rule[3]));order+=1
    def issue(self,code,count=1):self.counts[code]=self.counts.get(code,0)+count
    def read(self):
        root=self.root;box=numbers(root.get('viewBox',''));box=box if len(box)==4 and box[2]>0 and box[3]>0 else None
        raw_w,raw_h=root.get('width'),root.get('height')
        def physical(v):return bool(re.match(r'\s*'+NUMBER+r'\s*(mm|cm|in|pt|pc|q)\s*$',v or '',re.I))
        def absolute(v):return v is not None and '%' not in v and numeric(v,-1)>0
        width=length(raw_w) if absolute(raw_w) else box[2] if box else 300.
        height=length(raw_h) if absolute(raw_h) else box[3] if box else 150.
        if box and not (absolute(raw_w) and absolute(raw_h)):
            if absolute(raw_w):height=width*box[3]/box[2]
            elif absolute(raw_h):width=height*box[2]/box[3]
            else:width,height=box[2],box[3]
        mm=physical(raw_w) and physical(raw_h);scale=25.4/96 if mm else 1.
        view=viewbox(box,width,height,root.get('preserveAspectRatio')) if box else IDENTITY
        # SVG is y-down from the viewport top; the scene is y-up from its bottom.
        flip=list(IDENTITY);flip[0]=scale;flip[5]=-scale;flip[7]=height*scale
        self.base=multiply(tuple(flip),view)
        # CAD Native writes drawing X,-Y user coordinates; read them back unscaled.
        if self.drawing_frame:flip=list(IDENTITY);flip[5]=-1.;self.base=tuple(flip)
        self.size=(width*scale,height*scale);self.viewport=box or [0.,0.,width,height]
        self.world=max(self.size)*1e-4;self.units={'unit':'mm','status':'SVG-viewport-physical'} if mm else {'unit':'px' if absolute(raw_w) else 'drawing-unit','status':'SVG-viewport-user-units'}
        self.visit(root,self.base,{},[],'svg',True,0,root=True)
        merged=merge_glyph_runs(self.entities)
        if merged:self.issue('SVG_TEXT_GLYPHS_JOINED',merged)
        issues=[{'code':c,**({'count':n} if n>1 else {})} for c,n in sorted(self.counts.items())]
        return {'schemaVersion':'cad-scene-0.2','source':{'format':'SVG','name':self.source,'viewport':{'size':list(self.size),'viewBox':box}},'units':self.units,
            'layers':list(self.layers.values()),'entities':self.entities,'linetypes':list(self.linetypes.values()),
            'issues':issues+[{'code':'SVG_SUBSET','details':'Paths tessellated; clipping, masks, filters, markers, gradients (as average colour), external resources and advanced text are approximated or omitted as listed.'}],'complete':False}
    # ---------------------------------------------------------------- style cascade
    def computed(self,node,inherited,chain):
        attributes={}
        for key,value in node.attrib.items():
            key=local(key)
            if key in PROPERTIES:attributes[key]=value.strip()
        weighted=[]
        for selector,weight,order,declarations in self.rules:
            if matches(selector,chain):weighted.append((weight,order,declarations))
        style=dict(attributes);important={}
        for weight,order,declarations in sorted(weighted,key=lambda r:(r[0],r[1])):
            for key,(value,flag) in declarations.items():
                if key in PROPERTIES:(important if flag else style)[key]=value
        inline=declarations_of(node.get('style',''))
        for key,(value,flag) in inline.items():
            if key in PROPERTIES:
                if flag:important[key]=value
                elif key not in important:style[key]=value
        style.update(important)
        result={k:v for k,v in inherited.items() if k in INHERITED}
        parent_font=length(inherited.get('font-size','16'),16.,16.,16.)
        for key,value in style.items():
            if value=='inherit':value=inherited.get(key)
            if value is None:continue
            if key=='font-size':value=str(length(value,parent_font,parent_font,parent_font)) if value not in ('small','medium','large') else {'small':'13','medium':'16','large':'18'}[value]
            result[key]=value
        return result
    # ---------------------------------------------------------------- traversal
    def visit(self,node,m,inherited,chain,layer,visible,depth,root=False,referenced=False):
        if depth>64:raise DwgError('SVG_DEPTH_LIMIT')
        self.visits+=1
        if self.visits>500000:raise DwgError('SVG_ELEMENT_LIMIT')
        tag=local(node.tag)
        if self.skip and node.get('data-cad-entity-id') in self.skip:return
        if tag in ('defs','symbol','clipPath','mask','marker','pattern','linearGradient','radialGradient','filter','style','script','title','desc','metadata','font','font-face','foreignObject','cursor','view') and not referenced:
            if tag=='foreignObject':self.issue('SVG_FOREIGN_OBJECT_OMITTED')
            if tag=='script':self.issue('SVG_SCRIPT_IGNORED')
            return
        chain=chain+[(tag,node.get('id'),frozenset((node.get('class') or '').split()))]
        style=self.computed(node,inherited,chain)
        if style.get('display')=='none':
            if tag=='g' and depth==1:visible=False
            else:return
        try:local_matrix=matrix(node.get('transform',''))
        except DwgError:self.issue('SVG_TRANSFORM_UNSUPPORTED');return
        m=multiply(m,local_matrix)
        if node.get('clip-path') or style.get('clip-path','none')!='none':self.issue('SVG_CLIP_PATH_IGNORED')
        if style.get('mask','none')!='none':self.issue('SVG_MASK_IGNORED')
        if style.get('filter','none')!='none':self.issue('SVG_FILTER_IGNORED')
        if tag=='g' and depth==1 or tag=='g' and node.get('{http://www.inkscape.org/namespaces/inkscape}groupmode')=='layer':
            label=node.get('{http://www.inkscape.org/namespaces/inkscape}label') or node.get('data-name') or node.get('id')
            if label:
                entry=self.layers.setdefault(label,{'id':label,'name':label});layer=label
                if not visible:entry['flags']={'off':True}
        if tag in ('svg','g','a','switch','symbol') or root:
            if tag=='svg' and not root:m=multiply(m,self.nested_viewport(node,style))
            children=list(node)
            if tag=='switch':children=children[:1]
            for child in children:self.visit(child,m,style,chain,layer,visible,depth+1)
            return
        if tag=='use':self.use(node,m,style,chain,layer,visible,depth);return
        if tag=='text':self.text(node,m,style,layer,visible);return
        if tag=='image':self.issue('SVG_IMAGE_OMITTED');return
        if tag in ('rect','circle','ellipse','line','polyline','polygon','path'):self.shape(node,tag,m,style,layer,visible);return
        if tag not in ('tspan','textPath','stop'):self.issue('SVG_ELEMENT_UNSUPPORTED: '+tag[:32])
    def nested_viewport(self,node,style):
        x,y=length(node.get('x'),self.viewport[2]),length(node.get('y'),self.viewport[3])
        w,h=length(node.get('width','100%'),self.viewport[2]),length(node.get('height','100%'),self.viewport[3])
        box=numbers(node.get('viewBox',''));result=translate([x,y,0])
        if len(box)==4 and box[2]>0 and box[3]>0 and w>0 and h>0:result=multiply(result,viewbox(box,w,h,node.get('preserveAspectRatio')))
        return result
    def use(self,node,m,style,chain,layer,visible,depth):
        href=node.get('href') or node.get('{http://www.w3.org/1999/xlink}href') or ''
        target=self.ids.get(href[1:]) if href.startswith('#') else None
        if target is None:self.issue('SVG_USE_TARGET_MISSING');return
        if any(item[1]==href[1:] for item in chain):self.issue('SVG_USE_RECURSION');return
        m=multiply(m,translate([length(node.get('x'),self.viewport[2]),length(node.get('y'),self.viewport[3]),0]))
        kind=local(target.tag)
        if kind in ('symbol','svg'):
            box=numbers(target.get('viewBox',''));w=length(node.get('width') or target.get('width') or '100%',self.viewport[2]);h=length(node.get('height') or target.get('height') or '100%',self.viewport[3])
            if len(box)==4 and box[2]>0 and box[3]>0 and w>0 and h>0:m=multiply(m,viewbox(box,w,h,target.get('preserveAspectRatio')))
            inner=self.computed(target,style,chain+[(kind,target.get('id'),frozenset((target.get('class') or '').split()))])
            try:m=multiply(m,matrix(target.get('transform','')))
            except DwgError:self.issue('SVG_TRANSFORM_UNSUPPORTED');return
            for child in target:self.visit(child,m,inner,chain,layer,visible,depth+1)
            return
        self.visit(target,m,style,chain,layer,visible,depth+1,referenced=True)
    # ---------------------------------------------------------------- shapes
    def scale_of(self,m):return math.sqrt(abs(m[0]*m[5]-m[1]*m[4])) or 1.
    def paint(self,value,style,opacity):
        rgb,alpha=parse_color(value,parse_color(style.get('color','black'))[0] if style.get('color') else 0)
        if isinstance(rgb,tuple):
            target=self.ids.get(rgb[1]);color=self.gradient(target) if target is not None else None
            if color is None and rgb[2]:color,alpha=parse_color(rgb[2])
            if color is None or isinstance(color,(tuple,str)):self.issue('SVG_PAINT_SERVER_UNSUPPORTED');return None,0.
            return color,alpha*opacity
        if rgb=='invalid':self.issue('SVG_COLOR_SUBSTITUTED');return 0,opacity
        return rgb,alpha*opacity
    def gradient(self,node,depth=0):
        if node is None or depth>8:return None
        kind=local(node.tag)
        if kind not in ('linearGradient','radialGradient'):return None
        stops=[s for s in node if local(s.tag)=='stop']
        if not stops:
            href=node.get('href') or node.get('{http://www.w3.org/1999/xlink}href') or ''
            return self.gradient(self.ids.get(href[1:]),depth+1) if href.startswith('#') else None
        colors=[]
        for stop in stops:
            style={**{k:v for k,v in stop.attrib.items()},**{k:v for k,(v,_) in declarations_of(stop.get('style','')).items()}}
            rgb,_=parse_color(style.get('stop-color','black'))
            if isinstance(rgb,int):colors.append(rgb)
        if not colors:return None
        self.issue('SVG_GRADIENT_AS_AVERAGE_COLOR')
        return sum(round(sum((c>>s)&255 for c in colors)/len(colors))<<s for s in (16,8,0))
    def shape(self,node,tag,m,style,layer,visible):
        a=node.attrib;vw,vh=self.viewport[2],self.viewport[3];diagonal=math.hypot(vw,vh)/math.sqrt(2)
        font=length(style.get('font-size','16'),16.,16.,16.);tolerance=self.world/self.scale_of(m)
        paths=[];analytic=None
        if tag=='line':paths=[{'points':[[length(a.get('x1'),vw,font),length(a.get('y1'),vh,font)],[length(a.get('x2'),vw,font),length(a.get('y2'),vh,font)]],'closed':False}]
        elif tag in ('polyline','polygon'):
            values=numbers(a.get('points',''));points=[[values[i],values[i+1]] for i in range(0,len(values)-1,2)]
            if len(points)>=2:paths=[{'points':points,'closed':tag=='polygon'}]
        elif tag=='rect':
            x,y,w,h=length(a.get('x'),vw,font),length(a.get('y'),vh,font),length(a.get('width'),vw,font),length(a.get('height'),vh,font)
            if w<=0 or h<=0:return
            rx,ry=a.get('rx'),a.get('ry');rx=length(rx,vw,font) if rx not in (None,'auto') else None;ry=length(ry,vh,font) if ry not in (None,'auto') else None
            rx=ry if rx is None else rx;ry=rx if ry is None else ry;rx=min(max(rx or 0.,0.),w/2);ry=min(max(ry or 0.,0.),h/2)
            if rx>0 and ry>0:
                d=f'M{x+rx},{y} H{x+w-rx} A{rx},{ry} 0 0 1 {x+w},{y+ry} V{y+h-ry} A{rx},{ry} 0 0 1 {x+w-rx},{y+h} H{x+rx} A{rx},{ry} 0 0 1 {x},{y+h-ry} V{y+ry} A{rx},{ry} 0 0 1 {x+rx},{y} Z'
                paths,_=subpaths(d,tolerance)
            else:paths=[{'points':[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],'closed':True}]
        elif tag in ('circle','ellipse'):
            cx,cy=length(a.get('cx'),vw,font),length(a.get('cy'),vh,font)
            if tag=='circle':rx=ry=length(a.get('r'),diagonal,font)
            else:
                rx,ry=a.get('rx'),a.get('ry');rx=length(rx,vw,font) if rx not in (None,'auto') else None;ry=length(ry,vh,font) if ry not in (None,'auto') else None
                rx=ry if rx is None else rx;ry=rx if ry is None else ry
            if not rx or not ry or rx<=0 or ry<=0:return
            paths=[{'points':ellipse_points(cx,cy,rx,ry,tolerance),'closed':True}]
            analytic={'kind':'CIRCLE','center':[cx,cy,0.],'radius':rx,'normal':[0.,0.,1.]} if abs(rx-ry)<=1e-12*rx else \
                {'kind':'ELLIPSE','center':[cx,cy,0.],'majorAxis':[rx,0.,0.] if rx>=ry else [0.,ry,0.],'ratio':min(rx,ry)/max(rx,ry),'normal':[0.,0.,1.],'startParameter':0.,'endParameter':2*math.pi}
        else:
            paths,problem=subpaths(a.get('d',''),tolerance)
            if problem:self.issue(problem)
        if not paths:return
        if any(style.get(k,'none')!='none' for k in ('marker-start','marker-mid','marker-end')):self.issue('SVG_MARKER_OMITTED')
        if style.get('visibility') in ('hidden','collapse'):return
        opacity=max(0.,min(1.,numeric(style.get('opacity'),1.)))
        fill,fill_alpha=self.paint(style.get('fill','black'),style,opacity*max(0.,min(1.,numeric(style.get('fill-opacity'),1.))))
        stroke,stroke_alpha=self.paint(style.get('stroke','none'),style,opacity*max(0.,min(1.,numeric(style.get('stroke-opacity'),1.))))
        if tag!='line' and fill is not None and fill_alpha>0:self.fill(paths,m,fill,fill_alpha,style,layer,visible,tag)
        width=length(style.get('stroke-width','1'),diagonal,font)
        if stroke is not None and stroke_alpha>0 and width>0:self.stroke(paths,analytic,m,stroke,stroke_alpha,width,style,layer,visible,diagonal,font)
    def fill(self,paths,m,rgb,alpha,style,layer,visible,tag):
        rings=[p['points'] for p in paths if len(p['points'])>2]
        if not rings:return
        from .pdf_input import fill_triangles,fill_area,convex
        rule='evenodd' if style.get('fill-rule')=='evenodd' else 'nonzero'
        # Paper rule: only an initial root-level full-viewport white rectangle.
        if tag=='rect' and not self.entities and rgb==0xffffff and alpha>=1 and style.get('stroke','none')=='none' and tuple(m)==tuple(self.base) and len(rings)==1:
            xs=[p[0] for p in rings[0]];ys=[p[1] for p in rings[0]];x,y,w,h=self.viewport
            if all(abs(u-v)<=1e-7*max(w,h) for u,v in ((min(xs),x),(min(ys),y),(max(xs),x+w),(max(ys),y+h))):self.issue('SVG_PAPER_BACKDROP_HIDDEN');return
        style_out={'rgb':rgb,**({'opacity':round(alpha,4)} if alpha<1 else {})}
        simple=crossing_free(rings);equal=simple and (len(rings)==1 and convex([tuple(p) for p in rings[0]])!=0 or rule=='evenodd')
        if simple and not equal:
            try:
                nonzero,evenodd=fill_area(rings,'nonzero'),fill_area(rings,'evenodd');equal=abs(nonzero-evenodd)<=1e-9*max(nonzero,1e-300)
            except DwgError:self.issue('SVG_COMPLEX_FILL_OMITTED');return
        if equal:
            self.emit({'kind':'HATCH','solid':True,'elevation':0.,'paths':[{'kind':'polyline','vertices':[[*p,0.] for p in r],'flags':2,'bulges':[]} for r in rings]},m,style_out,layer,visible)
            return
        try:triangles=fill_triangles(rings,rule)
        except DwgError:self.issue('SVG_COMPLEX_FILL_OMITTED');return
        lookup={};vertices=[];indices=[]
        for p in triangles:
            i=lookup.get(p)
            if i is None:i=lookup[p]=len(vertices);vertices.append([p[0],p[1],0.])
            indices.append(i)
        self.issue('SVG_FILL_TESSELLATED_FOR_RULE')
        self.emit({'kind':'MESH','vertices':vertices,'indices':indices},m,style_out,layer,visible,{'displayOnly':True,'packetGeometry':'display-only'})
    def stroke(self,paths,analytic,m,rgb,alpha,width,style,layer,visible,diagonal,font):
        cap=style.get('stroke-linecap','butt');cap=cap if cap in ('butt','round','square') else 'butt'
        join=style.get('stroke-linejoin','miter');join={'miter-clip':'miter','arcs':'round'}.get(join,join);join=join if join in ('miter','round','bevel') else 'miter'
        out={'rgb':rgb,'linecap':cap,'linejoin':join,**({'opacity':round(alpha,4)} if alpha<1 else {})}
        world=width*self.scale_of(m)
        if style.get('vector-effect')=='non-scaling-stroke':out['lineweightMm']=width*25.4/96
        else:out['strokeWidth']=world
        if self.units['unit']=='mm' and 'strokeWidth' in out:out['lineweightMm']=world
        extra={}
        dashes=[length(v,diagonal,font) for v in re.split(r'[\s,]+',style.get('stroke-dasharray','none').strip()) if v and v!='none']
        if dashes and all(v>=0 for v in dashes) and sum(dashes)>0:
            if len(dashes)%2:dashes*=2
            offset=length(style.get('stroke-dashoffset','0'),diagonal,font)%sum(dashes);pattern=[]
            # Rotate the cycle by the dash offset; even entries draw, odd entries skip.
            items=[(v,i%2==0) for i,v in enumerate(dashes)]
            while offset>1e-12:
                v,on=items.pop(0)
                if v<=offset:offset-=v;items.append((v,on))
                else:items.insert(0,(v-offset,on));items.append((offset,on));offset=0
            for v,on in items:
                if pattern and (pattern[-1]>=0)==on and not (on and v==0):pattern[-1]+=v if on else -v
                elif on or v>0:pattern.append(v if on else -v)
            key=tuple(round(v,9) for v in pattern);handle=self.linetypes.get(key,{}).get('handle') or 'dash'+str(len(self.linetypes))
            self.linetypes.setdefault(key,{'id':'svg:'+handle,'handle':handle,'name':'SVG '+' '.join(f'{v:g}' for v in pattern),'patternLength':sum(abs(v) for v in pattern),'dashes':[{'length':v} for v in pattern]})
            out['resolvedLinetypeHandle']=handle;extra={'sourceId':'svg'}
        # strokeWidth is a world width: bake the transform so every consumer
        # (viewer overlay, writers) sees an identity entity matrix.
        a,b,c,d=m[0],m[1],m[4],m[5];s=self.scale_of(m)
        if 'resolvedLinetypeHandle' in out:
            key=next(k for k,v in self.linetypes.items() if v['handle']==out['resolvedLinetypeHandle']);scaled=tuple(round(v*s,9) for v in key)
            if scaled!=key:
                handle=self.linetypes.get(scaled,{}).get('handle') or 'dash'+str(len(self.linetypes))
                self.linetypes.setdefault(scaled,{'id':'svg:'+handle,'handle':handle,'name':'SVG '+' '.join(f'{v:g}' for v in scaled),'patternLength':sum(abs(v) for v in scaled),'dashes':[{'length':v} for v in scaled]})
                out['resolvedLinetypeHandle']=handle
        similar=abs(a*a+c*c-b*b-d*d)<=1e-9*s*s and abs(a*b+c*d)<=1e-9*s*s
        if analytic and similar:
            center=transform(m,analytic['center'])
            if analytic['kind']=='CIRCLE':self.emit({**analytic,'center':center,'radius':analytic['radius']*s},IDENTITY,out,layer,visible,extra);return
            self.emit({**analytic,'center':center,'majorAxis':transform(m,analytic['majorAxis'],True)},IDENTITY,out,layer,visible,extra);return
        for path in paths:
            points=[transform(m,[*p,0.]) for p in path['points']]
            if path['closed'] and len(points)>1 and points[0]==points[-1]:points=points[:-1]
            self.emit({'kind':'LWPOLYLINE','vertices':points,'closed':path['closed'] and len(points)>2,'bulges':[]},IDENTITY,out,layer,visible,extra)
    # ---------------------------------------------------------------- text
    def text(self,node,m,style,layer,visible):
        from .text_layout import font as system_font,layout
        chunks=[];vw,vh=self.viewport[2],self.viewport[3]
        def walk(element,inherited,x,y,first):
            current=self.computed(element,inherited,[(local(element.tag),element.get('id'),frozenset((element.get('class') or '').split()))]) if element is not node else inherited
            size=length(current.get('font-size','16'),16.,16.,16.)
            xs,ys=numbers(element.get('x','')),numbers(element.get('y',''));dx,dy=numbers(element.get('dx','')),numbers(element.get('dy',''))
            position=[xs[0] if xs else x,ys[0] if ys else y]
            if dx:position[0]+=dx[0]
            if dy:position[1]+=dy[0]
            def add(text,style_now,start,absolute):
                text=re.sub(r'\s+',' ',text)
                if not text.strip() and not chunks:return start
                family=(style_now.get('font-family') or 'Arial').split(',')[0].strip().strip('\'"') or 'Arial'
                family={'sans-serif':'Arial','serif':'Times New Roman','monospace':'Courier New'}.get(family.lower(),family)
                em=length(style_now.get('font-size','16'),16.,16.,16.);face,_,_=system_font(family);cap=face.cap/face.units if face else 1/1.4
                chunk={'text':text,'x':start[0],'y':start[1],'family':family,'size':em,'height':em*cap,'style':style_now,'absolute':absolute or not chunks}
                # Layout trims edge spaces; they still advance the next chunk.
                core=text.strip();spaces=(len(text)-len(core))*system_advance(family,' ')*em
                width=spaces+(layout({'kind':'TEXT','text':core.replace('\\','\\\\').replace('{','\\{').replace('}','\\}'),'height':em*cap},{'fontName':family})['width'] if core else 0.)
                chunk['width']=width;chunks.append(chunk);return [start[0]+width,start[1]]
            cursor=position;absolute=bool(xs or ys)
            if element.text:cursor=add(element.text,current,cursor,absolute);absolute=False
            for child in element:
                if local(child.tag) in ('tspan','textPath','a'):cursor=walk(child,current,cursor[0],cursor[1],False)
                if child.tail:cursor=add(child.tail,current,cursor,False)
            return cursor
        if style.get('visibility') in ('hidden','collapse'):return
        walk(node,style,length(node.get('x'),vw),length(node.get('y'),vh),True)
        if node.get('lengthAdjust') or node.get('textLength'):self.issue('SVG_TEXT_LENGTH_IGNORED')
        lines=[]
        for chunk in chunks:
            if chunk['absolute'] or not lines:lines.append([chunk])
            else:lines[-1].append(chunk)
        for line in lines:
            if not ''.join(c['text'] for c in line).strip():continue
            head=line[0];anchor=head['style'].get('text-anchor','start');shift={'middle':.5,'end':1.}.get(anchor,0.)
            total=sum(c['width'] for c in line);offset=-shift*total
            if line[0]['text'][:1].isspace() and len(line)==1:self.issue('SVG_TEXT_LEADING_SPACE_TRIMMED')
            # One TEXT per run of identical font/paint; tspans keep their own colours.
            runs=[]
            for chunk in line:
                key=(chunk['family'],round(chunk['size'],9),chunk['style'].get('fill','black'),chunk['style'].get('fill-opacity','1'),chunk['style'].get('opacity','1'),chunk['style'].get('dominant-baseline') or chunk['style'].get('alignment-baseline') or '')
                if runs and runs[-1][0]==key:runs[-1][1].append(chunk)
                else:runs.append((key,[chunk]))
            for key,run in runs:
                first=run[0];style_now=first['style'];raw=''.join(c['text'] for c in run);text=raw.strip()
                if not text:continue
                opacity=max(0.,min(1.,numeric(style_now.get('opacity'),1.)))
                rgb,alpha=self.paint(style_now.get('fill','black'),style_now,opacity*max(0.,min(1.,numeric(style_now.get('fill-opacity'),1.))))
                if rgb is None or alpha<=0:continue
                lead=len(raw)-len(raw.lstrip());x0=first['x']+offset+(lead*system_advance(first['family'],' ')*first['size'] if lead else 0.)
                vertical={'middle':2,'central':2,'hanging':3,'text-before-edge':3,'text-top':3}.get(key[5],0)
                tm=multiply(m,translate([x0,first['y'],0]));invert=list(IDENTITY);invert[5]=-1;tm=multiply(tm,invert)
                geometry={'kind':'TEXT','text':text.replace('\\','\\\\').replace('{','\\{').replace('}','\\}'),'insertion':[0.,0.,0.],'height':first['height'],'normal':[0.,0.,1.],'rotation':0.,
                    'widthFactor':1.,'horizontalAlign':0,'verticalAlign':vertical}
                if vertical:geometry['alignmentPoint']=[0.,0.,0.]
                self.emit(geometry,tm,{'rgb':rgb,**({'opacity':round(alpha,4)} if alpha<1 else {})},layer,visible)
                self.entities[-1]['textStyle']={'fontName':first['family'],'widthFactor':1.}
    def emit(self,geometry,m,style,layer,visible,extra=None):
        n=len(self.entities)
        self.entities.append({'id':'svg'+str(n),'handle':str(n),'layerId':layer,'matrix':list(m),'geometry':geometry,'style':style,
            'nativeType':geometry['kind'],'decodeStatus':'decoded','visible':visible,**(extra or {})})
        if n>=200000:raise DwgError('SVG_ENTITY_LIMIT')


def merge_glyph_runs(entities):
    """Join consecutive one-run TEXT entities that continue one baseline into one TEXT.

    Many SVG producers (PDF converters, plotters, our own glyph-positioned export) write every
    glyph as its own <text>. As separate entities each glyph would be selected, snapped and
    edited alone; a line of text is one entity in CAD. Glyphs join only when they are adjacent
    in drawing order with the same layer, paint, font, height and orientation, and the next
    origin lies on the baseline within about one em after the previous glyph's advance.
    Returns the number of entities joined away.
    """
    from .text_layout import layout,font as system_font
    def linear(m):return (m[0],m[1],m[4],m[5])
    def em(entity):
        # SVG font-size is the em; TEXT height is the cap height (as the reader computed it).
        face,_,_=system_font(entity.get('textStyle',{}).get('fontName','Arial'))
        return entity['geometry']['height']/(face.cap/face.units if face else 1/1.4)
    def width(entity):
        g=entity['geometry'];font=entity.get('textStyle',{}).get('fontName','Arial')
        text=g['text'];core=text.rstrip(' ')
        return layout({'kind':'TEXT','text':core,'height':g['height']},{'fontName':font})['width']+(len(text)-len(core))*system_advance(font,' ')*em(entity)
    result=[];joined=0;run=None
    for entity in entities:
        g=entity.get('geometry') or {}
        simple=g.get('kind')=='TEXT' and not g.get('horizontalAlign') and g.get('rotation',0.)==0. and g.get('widthFactor',1.)==1.
        if simple and run is not None:
            head=run['entity'];h=g['height'];a,b,c,d=linear(head['matrix'])
            same=(entity['layerId']==head['layerId'] and entity.get('visible',True)==head.get('visible',True) and entity['style']==head['style']
                  and entity.get('textStyle')==head.get('textStyle') and abs(h-head['geometry']['height'])<=1e-9*max(1.,h)
                  and g.get('verticalAlign',0)==head['geometry'].get('verticalAlign',0)
                  and all(abs(x-y)<=1e-9*max(1.,abs(x)) for x,y in zip(linear(entity['matrix']),(a,b,c,d))))
            det=a*d-b*c
            if same and abs(det)>1e-18:
                # Origin of this glyph in the run's text frame (x along the baseline).
                dx,dy=entity['matrix'][3]-head['matrix'][3],entity['matrix'][7]-head['matrix'][7]
                local_x,local_y=(d*dx-b*dy)/det,(-c*dx+a*dy)/det
                gap=local_x-run['advance']
                if abs(local_y)<=.05*h and -.3*h<=gap<=1.2*h:
                    space=system_advance(entity.get('textStyle',{}).get('fontName','Arial'),' ')*em(entity)
                    spaces=' '*max(0,min(8,round(gap/space))) if space>0 and gap>.5*space else ''
                    head['geometry']['text']+=spaces+g['text'];run['advance']=local_x+width(entity)
                    joined+=1;continue
        if simple:
            entity={**entity,'geometry':dict(g)};run={'entity':entity,'advance':width(entity)}
        else:run=None
        result.append(entity)
    entities[:]=result
    return joined
