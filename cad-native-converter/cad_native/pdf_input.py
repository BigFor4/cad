"""Original bounded classic-xref PDF path reader, with no PDF/CAD runtime dependency.

Static top-view paths on page one only. Unsupported operators remain diagnostics;
encrypted files, xref/object streams and external resources are never guessed.
"""
import math
import re
import zlib
from pathlib import Path
from .binary import DwgError
from .geometry import IDENTITY, multiply, transform


TOKEN=re.compile(rb'\s+|%[^\r\n]*|[-+]?(?:\d*\.\d+|\d+\.?\d*)|/[^\s\[\]<>()/%{}]+|<<|>>|[\[\]]|[^\s\[\]<>()/%{}]+')


def simplify(points,tolerance=.02):
    """Bounded iterative Douglas-Peucker in PDF points; preserve closed rings."""
    if len(points)<4:return points
    def section(values):
        keep={0,len(values)-1};work=[(0,len(values)-1)]
        while work:
            first,last=work.pop();a,b=values[first],values[last];dx,dy=b[0]-a[0],b[1]-a[1];span=dx*dx+dy*dy
            worst,index=0.,None
            for i in range(first+1,last):
                p=values[i];t=max(0.,min(1.,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/span)) if span else 0.
                error=(p[0]-a[0]-t*dx)**2+(p[1]-a[1]-t*dy)**2
                if error>worst:worst,index=error,i
            if worst>tolerance*tolerance and index is not None:keep.add(index);work.extend([(first,index),(index,last)])
        return [values[i] for i in sorted(keep)]
    if points[0]==points[-1]:
        split=max(range(1,len(points)-1),key=lambda i:math.dist(points[0],points[i]))
        return section(points[:split+1])[:-1]+section(points[split:])
    return section(points)


class Lexer:
    def __init__(self,data,position=0):self.data,self.position,self.peeked=data,position,None
    def next(self):
        if self.peeked is not None:
            value=self.peeked;self.peeked=None;return value
        data=self.data
        while self.position<len(data):
            if data[self.position]==40:
                start=self.position;self.position+=1;depth=1
                while self.position<len(data) and depth:
                    c=data[self.position];self.position+=1
                    if c==92:self.position+=1
                    elif c==40:depth+=1
                    elif c==41:depth-=1
                if depth:raise DwgError('PDF_STRING_TRUNCATED')
                return ('string',data[start+1:self.position-1])
            if data[self.position]==60 and data[self.position:self.position+2]!=b'<<':
                end=data.find(b'>',self.position+1)
                if end<0:raise DwgError('PDF_HEX_STRING_TRUNCATED')
                value=('hex',data[self.position+1:end]);self.position=end+1;return value
            match=TOKEN.match(data,self.position)
            if not match:raise DwgError('PDF_TOKEN_INVALID')
            value=match[0];self.position=match.end()
            if value.isspace() or value.startswith(b'%'):continue
            if re.fullmatch(rb'[-+]?(?:\d*\.\d+|\d+\.?\d*)',value):return float(value) if b'.' in value else int(value)
            return value.decode('latin1')
        return None
    def peek(self):
        if self.peeked is None:self.peeked=self.next()
        return self.peeked
    def value(self,depth=0):
        if depth>32:raise DwgError('PDF_OBJECT_DEPTH_LIMIT')
        value=self.next()
        if value=='<<':
            result={}
            while self.peek()!='>>':
                key=self.next()
                if not isinstance(key,str) or not key.startswith('/'):raise DwgError('PDF_DICTIONARY_INVALID')
                result[key]=self.value(depth+1)
                if len(result)>100000:raise DwgError('PDF_DICTIONARY_LIMIT')
            self.next();return result
        if value=='[':
            result=[]
            while self.peek()!=']':
                if self.peek() is None:raise DwgError('PDF_ARRAY_TRUNCATED')
                result.append(self.value(depth+1))
                if len(result)>100000:raise DwgError('PDF_ARRAY_LIMIT')
            self.next();return result
        if isinstance(value,int):
            position,peeked=self.position,self.peeked
            second=self.next()
            if isinstance(second,int) and self.next()=='R':return ('ref',value,second)
            self.position,self.peeked=position,peeked
        return value


class Document:
    def __init__(self,path):
        self.data=Path(path).read_bytes();self.offsets={};self.cache={};self.expanded=0
        matches=list(re.finditer(rb'startxref\s+(\d+)\s+%%EOF',self.data))
        if not self.data.startswith(b'%PDF-') or not matches:raise DwgError('PDF_XREF_MISSING')
        offset=int(matches[-1][1]);seen=set();trailers=[]
        while offset:
            if offset in seen or len(seen)>16:raise DwgError('PDF_XREF_CHAIN_INVALID')
            seen.add(offset);lex=Lexer(self.data,offset)
            if lex.next()!='xref':raise DwgError('PDF_XREF_STREAM_UNSUPPORTED')
            while lex.peek()!='trailer':
                first,count=lex.next(),lex.next()
                if not isinstance(first,int) or not isinstance(count,int) or not 0<=count<=1000000:raise DwgError('PDF_XREF_INVALID')
                for i in range(count):
                    at,generation,flag=lex.next(),lex.next(),lex.next()
                    if flag=='n':self.offsets.setdefault(first+i,(at,generation))
            lex.next();trailer=lex.value();trailers.append(trailer);offset=trailer.get('/Prev',0)
        if any('/Encrypt' in t for t in trailers):raise DwgError('PDF_ENCRYPTED_UNSUPPORTED')
        root=next((t['/Root'] for t in trailers if '/Root' in t),None)
        self.catalog=self.resolve(root)
    def resolve(self,value):
        if isinstance(value,tuple) and value[0]=='ref':return self.object(value[1])
        return value
    def object(self,identifier):
        if identifier in self.cache:return self.cache[identifier]
        if identifier not in self.offsets:raise DwgError('PDF_OBJECT_MISSING')
        at,generation=self.offsets[identifier];lex=Lexer(self.data,at)
        if (lex.next(),lex.next(),lex.next())!=(identifier,generation,'obj'):raise DwgError('PDF_OBJECT_OFFSET_INVALID')
        value=lex.value();self.cache[identifier]=value
        if isinstance(value,dict) and lex.next()=='stream':
            p=lex.position
            if self.data[p:p+2]==b'\r\n':p+=2
            elif self.data[p:p+1] in (b'\r',b'\n'):p+=1
            else:raise DwgError('PDF_STREAM_EOL_INVALID')
            length=self.resolve(value.get('/Length'))
            if type(length)!=int or length<0 or p+length>len(self.data):raise DwgError('PDF_STREAM_LENGTH_INVALID')
            value['_stream']=self.data[p:p+length]
        return value
    def stream(self,value):
        value=self.resolve(value);data=value.get('_stream',b'');filters=self.resolve(value.get('/Filter',[]))
        filters=filters if isinstance(filters,list) else [filters]
        if value.get('/DecodeParms'):raise DwgError('PDF_PREDICTOR_UNSUPPORTED')
        for kind in filters:
            if kind!='/FlateDecode':raise DwgError('PDF_FILTER_UNSUPPORTED: '+str(kind))
            decoder=zlib.decompressobj();data=decoder.decompress(data,128*1024*1024+1)
            if len(data)>128*1024*1024 or decoder.unconsumed_tail or not decoder.eof:raise DwgError('PDF_STREAM_EXPANSION_LIMIT')
        self.expanded+=len(data)
        if self.expanded>192*1024*1024:raise DwgError('PDF_DOCUMENT_EXPANSION_LIMIT')
        return data
    def first_page(self):
        node=self.resolve(self.catalog['/Pages']);inherited={};seen=set()
        for _ in range(64):
            if id(node) in seen:raise DwgError('PDF_PAGE_TREE_CYCLE')
            seen.add(id(node));inherited.update({k:v for k,v in node.items() if k in ('/Resources','/MediaBox','/Rotate')})
            if node.get('/Type')=='/Page':return {**inherited,**node}
            children=self.resolve(node.get('/Kids',[]))
            if not children:raise DwgError('PDF_PAGE_MISSING')
            node=self.resolve(children[0])
        raise DwgError('PDF_PAGE_TREE_LIMIT')


def read(path):
    document=Document(path);page=document.first_page();resources=document.resolve(page.get('/Resources',{}));properties=document.resolve(resources.get('/Properties',{}))
    layers={'PDF':{'id':'PDF','name':'PDF'}};entities=[];issues=set();groups={};fill_groups={}
    state={'matrix':list(IDENTITY),'stroke':0,'fill':0,'layer':'PDF','width':1.,'cap':'butt','join':'miter'};stack=[];paths=[];current=[];marked=[];paint_count=0;active=None
    def layer_name(value):
        resource=document.resolve(properties.get(value,{}));name=resource.get('/Name',value)
        if isinstance(name,tuple) and name[0]=='string':name=name[1].decode('utf-8',errors='replace')
        return str(name)
    vertex_count=0
    def add_geometry(kind,values,color):
        nonlocal vertex_count,active
        if kind=='LINE_SEGMENTS':vertex_count+=len(values)
        if vertex_count>8000000:raise DwgError('PDF_GEOMETRY_BUDGET_EXCEEDED')
        target=groups if kind=='LINE_SEGMENTS' else fill_groups
        factor=math.sqrt(abs(state['matrix'][0]*state['matrix'][5]-state['matrix'][1]*state['matrix'][4]))
        key=(state['layer'],color,state['width']*factor if kind=='LINE_SEGMENTS' else 0.,state['cap'],state['join'])
        if active and (active[0]!=kind or active[1]!=key):
            previous,token=active;buffer=groups if previous=='LINE_SEGMENTS' else fill_groups
            if token in buffer:flush(previous,token,buffer)
        active=(kind,key)
        if key not in target:target[key]=[]
        for start in range(0,len(values),6000):
            target.setdefault(key,[]).extend(values[start:start+6000])
            if len(target[key])>=6000:flush(kind,key,target)
    def flush(kind,key,target):
        nonlocal vertex_count
        vertices=target.pop(key)
        if kind=='LINE_SEGMENTS':geometry={'kind':kind,'vertices':vertices}
        else:
            unique=[];indices=[];lookup={}
            for p in vertices:
                token=tuple(p)
                if token not in lookup:lookup[token]=len(unique);unique.append(p)
                indices.append(lookup[token])
            vertex_count+=len(unique)
            if vertex_count>8000000:raise DwgError('PDF_GEOMETRY_BUDGET_EXCEEDED')
            geometry={'kind':'MESH','vertices':unique,'indices':indices}
        entities.append({'id':'pdf'+str(len(entities)),'handle':str(len(entities)),'layerId':key[0],
            'matrix':list(IDENTITY),'geometry':geometry,'style':{'rgb':key[1],'strokeWidth':key[2],'linecap':key[3],'linejoin':key[4]},'nativeType':'PDF_VECTOR',
            'decodeStatus':'decoded','visible':True,'displayOnly':True,'packetGeometry':'display-only'})
        if len(entities)>200000:raise DwgError('PDF_ENTITY_LIMIT')
    def paint(stroke,fill,close=False,even_odd=False):
        nonlocal paths,current,paint_count
        if current:paths.append(current)
        paths=[simplify(p) for p in paths]
        # Only the first unlayered, opaque white rectangle matching MediaBox
        # is a paper backdrop. Retain its provenance; never filter all white ink.
        media=document.resolve(page.get('/MediaBox',[]))
        if paint_count==0 and fill and not stroke and state['layer']=='PDF' and state['fill']==0xffffff and len(paths)==1 and len(paths[0]) in (4,5) and len(media)==4:
            points=paths[0];corners={(round(x,4),round(y,4)) for x,y in ((media[0],media[1]),(media[2],media[1]),(media[2],media[3]),(media[0],media[3]))}
            if {(round(p[0],4),round(p[1],4)) for p in points}==corners:
                issues.add('PDF_PAPER_BACKDROP_HIDDEN');paint_count+=1;paths=[];current=[];return
        paint_count+=1
        for points in paths:
            if close and points and points[-1]!=points[0]:points.append(points[0])
            if stroke:add_geometry('LINE_SEGMENTS',[p for a,b in zip(points,points[1:]) for p in (a,b)],state['stroke'])
        if fill:
            # Keep contours from each paint together so glyph holes remain holes.
            rings=[{'kind':'polyline','vertices':p,'bulges':[],'flags':2} for p in paths if len(p)>2]
            if rings:
                from .hatch_render import render
                # Independent glyph contours must not form one enormous scan grid.
                boxes=[(min(p[0] for p in ring['vertices']),min(p[1] for p in ring['vertices']),
                    max(p[0] for p in ring['vertices']),max(p[1] for p in ring['vertices'])) for ring in rings]
                parents=list(range(len(rings)))
                def root(i):
                    while parents[i]!=i:parents[i]=parents[parents[i]];i=parents[i]
                    return i
                active=[]
                for i in sorted(range(len(rings)),key=lambda i:boxes[i][0]):
                    box=boxes[i];active=[j for j in active if boxes[j][2]>=box[0]]
                    for j in active:
                        if boxes[j][1]<=box[3] and boxes[j][3]>=box[1]:parents[root(j)]=root(i)
                    active.append(i)
                clusters={}
                for i,ring in enumerate(rings):clusters.setdefault(root(i),[]).append(ring)
                for cluster in clusters.values():
                    try:
                        from .polygon import triangulate
                        fills=triangulate([ring['vertices'] for ring in cluster],rule='evenodd' if even_odd else 'nonzero')
                    except DwgError:
                        if not even_odd:issues.add('PDF_COMPLEX_FILL_OMITTED');continue
                        try:_,fills=render({'solid':True,'paths':cluster,'elevation':0.},IDENTITY,.1,limit=4096)
                        except DwgError:
                            issues.add('PDF_COMPLEX_FILL_OMITTED');continue
                    triangles=[v for polygon in fills for i in range(1,len(polygon)-1) for v in (polygon[0],polygon[i],polygon[i+1])]
                    add_geometry('MESH',triangles,state['fill'])
        paths=[];current=[]
    contents=document.resolve(page.get('/Contents',[]));contents=contents if isinstance(contents,list) else [contents]
    count=0
    for source in contents:
        lex=Lexer(document.stream(source));args=[]
        while True:
            value=lex.next()
            if value is None:break
            count+=1
            if count>30000000:raise DwgError('PDF_OPERATOR_LIMIT')
            if isinstance(value,(int,float,tuple)) or (isinstance(value,str) and value.startswith('/')) or value in ('[',']'):
                args.append(value)
                if len(args)>256:raise DwgError('PDF_OPERAND_LIMIT')
                continue
            op=value
            def point(x,y):return transform(state['matrix'],[float(x),float(y),0.])
            if op=='q':
                if len(stack)>=64:raise DwgError('PDF_GRAPHICS_STACK_LIMIT')
                stack.append(dict(state))
            elif op=='Q':
                if not stack:raise DwgError('PDF_GRAPHICS_STACK_UNDERFLOW')
                state=stack.pop()
            elif op=='cm' and len(args)==6:
                a,b,c,d,e,f=map(float,args);m=list(IDENTITY);m[0],m[4],m[1],m[5],m[3],m[7]=a,b,c,d,e,f
                state['matrix']=multiply(state['matrix'],m)
            elif op=='w' and len(args)==1:
                state['width']=max(0.,float(args[0]))
            elif op in ('J','j') and len(args)==1:
                state['cap' if op=='J' else 'join']=({0:'butt',1:'round',2:'square'} if op=='J' else {0:'miter',1:'round',2:'bevel'}).get(int(args[0]),'butt' if op=='J' else 'miter')
            elif op=='m' and len(args)==2:
                if current:paths.append(current)
                current=[point(*args)]
            elif op=='l' and len(args)==2:current.append(point(*args))
            elif op in ('c','v','y') and current:
                a=current[-1]
                if op=='c' and len(args)==6:b,c,d=[point(*args[i:i+2]) for i in (0,2,4)]
                elif op=='v' and len(args)==4:b=a;c,d=[point(*args[i:i+2]) for i in (0,2)]
                elif op=='y' and len(args)==4:b,d=[point(*args[i:i+2]) for i in (0,2)];c=d
                else:raise DwgError('PDF_CURVE_OPERANDS_INVALID')
                distance=sum(math.dist(p,q) for p,q in zip([a,b,c],[b,c,d]));steps=min(256,max(2,math.ceil(distance/.5)))
                for i in range(1,steps+1):
                    t=i/steps;current.append([(1-t)**3*a[k]+3*(1-t)**2*t*b[k]+3*(1-t)*t*t*c[k]+t**3*d[k] for k in range(3)])
            elif op=='re' and len(args)==4:
                x,y,w,h=map(float,args)
                if current:paths.append(current)
                current=[point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h),point(x,y)]
            elif op=='h':
                if current and current[0]!=current[-1]:current.append(current[0])
            elif op in ('S','s','f','F','f*','B','B*','b','b*','n'):
                paint(op in ('S','s','B','B*','b','b*'),op in ('f','F','f*','B','B*','b','b*'),op in ('s','b','b*'),op.endswith('*'))
            elif op in ('RG','rg','G','g','K','k'):
                values=list(map(float,args));rgb=values*3 if len(values)==1 else values
                if len(values)==4:rgb=[(1-values[k])*(1-values[3]) for k in range(3)]
                if len(rgb)!=3:raise DwgError('PDF_COLOR_OPERANDS_INVALID')
                state['stroke' if op.isupper() else 'fill']=sum(round(max(0,min(1,v))*255)<<(16-8*i) for i,v in enumerate(rgb))
            elif op=='BDC':
                marked.append(state['layer'])
                if len(args)>=2 and args[0]=='/OC':
                    name=layer_name(args[1]);state['layer']=name;layers.setdefault(name,{'id':name,'name':name})
            elif op=='BMC':marked.append(state['layer'])
            elif op=='EMC':
                if marked:state['layer']=marked.pop()
            elif op in ('W','W*','Do','sh','Tj','TJ',"'",'"'):issues.add('PDF_OPERATOR_UNSUPPORTED: '+op)
            elif op not in ('w','J','j','M','d','ri','i','gs','BMC','BT','ET','Tf','Tc','Tw','Tz','TL','Tr','Ts','Td','TD','Tm','T*'):
                issues.add('PDF_OPERATOR_UNSUPPORTED: '+str(op))
            args=[]
    for key in list(groups):flush('LINE_SEGMENTS',key,groups)
    for key in list(fill_groups):flush('MESH',key,fill_groups)
    if page.get('/Rotate',0):issues.add('PDF_PAGE_ROTATION_UNSUPPORTED')
    return {'schemaVersion':'cad-scene-0.2','source':{'format':'PDF','name':Path(path).name},'units':{'unit':'pt','status':'PDF-default-user-space'},
        'layers':list(layers.values()),'entities':entities,'issues':[{'code':issue} for issue in sorted(issues)]+[
            {'code':'PDF_VECTOR_SUBSET','details':'Page 1 path display only; no native text semantics, plot layouts, raster images or clipping reconstruction.'}],'complete':False}
