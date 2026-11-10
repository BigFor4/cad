"""Original bounded PDF page reader (page one) with no PDF/CAD runtime dependency.

Classic, stream and hybrid cross-reference sections, object streams and the
non-image filters/predictors are decoded. Page content runs through a graphics
state: CTM, q/Q, Form XObjects, convex clips, colour spaces, ExtGState, dashes
and text placement. Images, shading detail, soft masks and blend modes are never
guessed; they remain explicit issues. Encrypted files are rejected.
"""
import math
import re
import zlib
from pathlib import Path
from .binary import DwgError
from .geometry import IDENTITY


TOKEN=re.compile(rb'(?P<n>[-+]?(?:\d+\.?\d*|\.\d+))(?=[\s()<>\[\]{}/%]|\Z)|(?P<name>/[^\s()<>\[\]{}/%]*)|(?P<d><<|>>|[\[\]{}])|(?P<s>\()|(?P<h><[^<>]*>)|(?P<c>%[^\r\n]*)|(?P<k>[^\s()<>\[\]{}/%]+)')
SPECIAL=re.compile(rb'[()\\\r]')
ESCAPE={110:b'\n',114:b'\r',116:b'\t',98:b'\b',102:b'\f',40:b'(',41:b')',92:b'\\'}
STREAM_LIMIT=160*1024*1024
HAIRLINE=.05  # page points: thinner strokes are device hairlines, not geometric widths
FLATNESS=.02  # page points: curve flattening and simplification tolerance
CAPS={0:'butt',1:'round',2:'square'};JOINS={0:'miter',1:'round',2:'bevel'}
PDFDOC='•†‡…—–ƒ⁄‹›−‰„“”‘’‚™ﬁﬂŁŒŠŸŽıłœšž�€'


def simplify(points,tolerance=FLATNESS):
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


# ------------------------------------------------------------------ lexical layer
def number(text):
    try:return float(text) if b'.' in text else int(text)
    except ValueError:return 0


def name(raw):
    text=raw[1:]
    if b'#' in text:text=re.sub(rb'#([0-9A-Fa-f]{2})',lambda m:bytes([int(m[1],16)]),text)
    return '/'+text.decode('latin1')


def hexbytes(raw):
    digits=re.sub(rb'[^0-9A-Fa-f]',b'',raw)
    return bytes.fromhex((digits+b'0' if len(digits)%2 else digits).decode())


def literal(data,i):
    """Unescape a literal string whose '(' ends before i; return (bytes, end)."""
    out=[];depth=1;n=len(data)
    while True:
        m=SPECIAL.search(data,i)
        if not m:raise DwgError('PDF_STRING_TRUNCATED')
        j=m.start();out.append(data[i:j]);c=data[j];i=j+1
        if c==40:depth+=1;out.append(b'(')
        elif c==41:
            depth-=1
            if not depth:return b''.join(out),i
            out.append(b')')
        elif c==13:out.append(b'\n');i+=data[i:i+1]==b'\n'
        elif i<n:
            c=data[i];i+=1
            if c in ESCAPE:out.append(ESCAPE[c])
            elif 48<=c<=55:
                value=c-48
                for _ in range(2):
                    if i<n and 48<=data[i]<=55:value=value*8+data[i]-48;i+=1
                    else:break
                out.append(bytes([value&255]))
            elif c==13:i+=data[i:i+1]==b'\n'
            elif c!=10:out.append(bytes([c]))


def text_string(value):
    """PDF text string (UTF-16 BOM, UTF-8 BOM or PDFDocEncoding) to str."""
    if isinstance(value,str):return value[1:] if value.startswith('/') else value
    if not isinstance(value,bytes):return str(value)
    if value[:2]==b'\xfe\xff':return value[2:].decode('utf-16-be',errors='replace')
    if value[:2]==b'\xff\xfe':return value[2:].decode('utf-16-le',errors='replace')
    if value[:3]==b'\xef\xbb\xbf':return value[3:].decode('utf-8',errors='replace')
    return ''.join(PDFDOC[c-128] if 128<=c<=160 else chr(c) for c in value)


class Parser:
    """Bounded object parser: numbers, names, strings, arrays, dictionaries and references."""
    def __init__(self,data,position=0):self.data,self.position=data,position
    def token(self):
        data=self.data
        while True:
            m=TOKEN.search(data,self.position)
            if not m:self.position=len(data);return None
            self.position=m.end();kind=m.lastgroup
            if kind=='c':continue
            if kind=='n':return 'n',number(m[0])
            if kind=='name':return 'v',name(m[0])
            if kind=='s':value,self.position=literal(data,self.position);return 'v',value
            if kind=='h':return 'v',hexbytes(m[0][1:-1])
            return ('d' if kind=='d' else 'k'),m[0]
    def value(self,depth=0):
        if depth>64:raise DwgError('PDF_OBJECT_DEPTH_LIMIT')
        save=self.position;t=self.token()
        if t is None:raise DwgError('PDF_OBJECT_TRUNCATED')
        kind,v=t
        if kind=='n':
            if isinstance(v,int) and v>=0:
                after=self.position;second=self.token()
                if second and second[0]=='n' and isinstance(second[1],int) and self.token()==('k',b'R'):return ('ref',v,second[1])
                self.position=after
            return v
        if kind=='v':return v
        if kind=='d':
            if v==b'[':
                result=[]
                while True:
                    before=self.position;t=self.token()
                    if t is None:raise DwgError('PDF_ARRAY_TRUNCATED')
                    if t==('d',b']'):return result
                    self.position=before;result.append(self.value(depth+1))
                    if len(result)>1000000:raise DwgError('PDF_ARRAY_LIMIT')
            if v==b'<<':
                result={}
                while True:
                    t=self.token()
                    if t is None:raise DwgError('PDF_DICTIONARY_TRUNCATED')
                    if t==('d',b'>>'):return result
                    if t[0]=='v' and isinstance(t[1],str):result[t[1]]=self.value(depth+1)
                    if len(result)>100000:raise DwgError('PDF_DICTIONARY_LIMIT')
            self.position=save;return None
        return {b'true':True,b'false':False,b'null':None}.get(v,v.decode('latin1'))


# ------------------------------------------------------------------ filters
def inflate(data,limit,issues):
    for bits in (15,-15):
        decoder=zlib.decompressobj(bits)
        try:
            out=decoder.decompress(data,limit+1)
            if len(out)>limit or decoder.unconsumed_tail:raise DwgError('PDF_STREAM_EXPANSION_LIMIT')
            if not decoder.eof:issues.add('PDF_STREAM_TRUNCATED')
            return out
        except zlib.error:
            decoder=zlib.decompressobj(bits);parts=[];size=0
            for start in range(0,len(data),1024):
                try:part=decoder.decompress(data[start:start+1024])
                except zlib.error:break
                parts.append(part);size+=len(part)
                if size>limit:raise DwgError('PDF_STREAM_EXPANSION_LIMIT')
            if size:issues.add('PDF_STREAM_CORRUPT_PREFIX_DECODED');return b''.join(parts)
    raise DwgError('PDF_FLATE_INVALID')


def predict(data,params):
    predictor=int(params.get('/Predictor',1) or 1)
    if predictor<2:return data
    colors,bits,columns=int(params.get('/Colors',1)),int(params.get('/BitsPerComponent',8)),int(params.get('/Columns',1))
    bpp=max(1,colors*bits//8);row=(colors*bits*columns+7)//8
    if row<=0 or row>1<<24:raise DwgError('PDF_PREDICTOR_INVALID')
    if predictor==2:
        if bits!=8:raise DwgError('PDF_PREDICTOR_UNSUPPORTED')
        out=bytearray(data)
        for start in range(0,len(out),row):
            for i in range(start+bpp,min(start+row,len(out))):out[i]=(out[i]+out[i-bpp])&255
        return bytes(out)
    out=bytearray();prior=bytearray(row);i=0
    while i<len(data):
        kind=data[i];line=bytearray(data[i+1:i+1+row]);i+=row+1
        if len(line)<row:line.extend(bytes(row-len(line)))
        if kind==1:
            for k in range(bpp,row):line[k]=(line[k]+line[k-bpp])&255
        elif kind==2:line=bytearray((a+b)&255 for a,b in zip(line,prior))
        elif kind==3:
            for k in range(row):line[k]=(line[k]+((line[k-bpp] if k>=bpp else 0)+prior[k])//2)&255
        elif kind==4:
            for k in range(row):
                a=line[k-bpp] if k>=bpp else 0;b=prior[k];c=prior[k-bpp] if k>=bpp else 0;p=a+b-c;pa,pb,pc=abs(p-a),abs(p-b),abs(p-c)
                line[k]=(line[k]+(a if pa<=pb and pa<=pc else b if pb<=pc else c))&255
        out.extend(line);prior=line
    return bytes(out)


def ascii85(data):
    data=re.sub(rb'\s',b'',data)
    if data.startswith(b'<~'):data=data[2:]
    end=data.find(b'~>');data=data[:end] if end>=0 else data;out=bytearray();group=[]
    for c in data:
        if c==122 and not group:out.extend(bytes(4));continue
        if not 33<=c<=117:continue
        group.append(c-33)
        if len(group)==5:
            value=0
            for v in group:value=value*85+v
            out.extend((value&0xffffffff).to_bytes(4,'big'));group=[]
    if len(group)>1:
        size=len(group);value=0
        for v in group+[84]*(5-size):value=value*85+v
        out.extend((value&0xffffffff).to_bytes(4,'big')[:size-1])
    return bytes(out)


def runlength(data,limit):
    out=bytearray();i=0
    while i<len(data):
        n=data[i];i+=1
        if n==128:break
        if n<128:out.extend(data[i:i+n+1]);i+=n+1
        else:out.extend(data[i:i+1]*(257-n));i+=1
        if len(out)>limit:raise DwgError('PDF_STREAM_EXPANSION_LIMIT')
    return bytes(out)


def lzw(data,early,limit):
    out=bytearray();table=[bytes([i]) for i in range(256)]+[b'',b''];bits=9;buffer=count=0;previous=None
    for byte in data:
        buffer=((buffer<<8)|byte)&0xffffff;count+=8
        while count>=bits:
            count-=bits;code=(buffer>>count)&((1<<bits)-1)
            if code==256:table=table[:258];bits=9;previous=None;continue
            if code==257:return bytes(out)
            if previous is None:entry=table[code] if code<len(table) else b''
            elif code<len(table):entry=table[code];table.append(previous+entry[:1])
            elif code==len(table):entry=previous+previous[:1];table.append(entry)
            else:raise DwgError('PDF_LZW_INVALID')
            out.extend(entry);previous=entry
            if len(out)>limit:raise DwgError('PDF_STREAM_EXPANSION_LIMIT')
            if len(table)+early>=(1<<bits) and bits<12:bits+=1
    return bytes(out)


def unfilter(kind,data,params,limit,issues):
    params=params if isinstance(params,dict) else {}
    if kind in ('/FlateDecode','/Fl'):return predict(inflate(data,limit,issues),params)
    if kind in ('/LZWDecode','/LZW'):return predict(lzw(data,int(params.get('/EarlyChange',1)),limit),params)
    if kind in ('/ASCIIHexDecode','/AHx'):return hexbytes(data.split(b'>',1)[0])
    if kind in ('/ASCII85Decode','/A85'):return ascii85(data)
    if kind in ('/RunLengthDecode','/RL'):return runlength(data,limit)
    if kind=='/Crypt':return data
    raise DwgError('PDF_FILTER_UNSUPPORTED: '+str(kind))


# ------------------------------------------------------------------ document layer
ENTRY=re.compile(rb'\s*(\d{1,10})\s+(\d{1,5})\s+([nf])')


class Document:
    def __init__(self,path):
        self.data=Path(path).read_bytes();self.offsets={};self.cache={};self.packed={};self.expanded=0;self.issues=set();self.scanned=None
        if self.data.find(b'%PDF-',0,1024)<0:raise DwgError('PDF_HEADER_MISSING')
        try:trailers=self.sections()
        except DwgError as error:
            if 'LIMIT' in str(error):raise
            self.offsets={};trailers=self.reconstruct();self.issues.add('PDF_XREF_RECONSTRUCTED')
        if any('/Encrypt' in t for t in trailers):raise DwgError('PDF_ENCRYPTED_UNSUPPORTED')
        root=next((t['/Root'] for t in trailers if '/Root' in t),None)
        self.catalog=self.resolve(root)
        if not isinstance(self.catalog,dict) or '/Pages' not in self.catalog:
            catalog=next((v for v in (self.object(k) for k in sorted(self.scan())) if isinstance(v,dict) and v.get('/Type')=='/Catalog'),None)
            if catalog is None:raise DwgError('PDF_CATALOG_MISSING')
            self.catalog=catalog;self.issues.add('PDF_CATALOG_RECOVERED')
    def sections(self):
        found=list(re.finditer(rb'startxref\s*(\d+)',self.data[-65536:]))
        if not found:raise DwgError('PDF_XREF_MISSING')
        offset=int(found[-1][1]);seen=set();trailers=[]
        while offset:
            if offset in seen or len(seen)>64 or offset>=len(self.data):raise DwgError('PDF_XREF_CHAIN_INVALID')
            seen.add(offset);parser=Parser(self.data,offset);first=parser.token()
            if first==('k',b'xref'):
                trailer=self.table(parser);extra=trailer.get('/XRefStm')
                if isinstance(extra,int) and extra not in seen:seen.add(extra);self.stream_section(extra)
            elif first and first[0]=='n':trailer=self.stream_section(offset)
            else:raise DwgError('PDF_XREF_INVALID')
            trailers.append(trailer);previous=trailer.get('/Prev');offset=previous if isinstance(previous,int) and previous>0 else 0
        return trailers
    def table(self,parser):
        while True:
            t=parser.token()
            if t is None:raise DwgError('PDF_XREF_INVALID')
            if t==('k',b'trailer'):
                trailer=parser.value()
                if not isinstance(trailer,dict):raise DwgError('PDF_TRAILER_INVALID')
                return trailer
            count=parser.token()
            if t[0]!='n' or not count or count[0]!='n' or not 0<=count[1]<=10000000:raise DwgError('PDF_XREF_INVALID')
            position=parser.position
            for i in range(count[1]):
                m=ENTRY.match(self.data,position)
                if not m:raise DwgError('PDF_XREF_INVALID')
                position=m.end()
                if m[3]==b'n' and int(m[1])>0:self.offsets.setdefault(t[1]+i,(int(m[1]),int(m[2])))
            parser.position=position
    def stream_section(self,offset):
        parsed=self.parse_at(offset)
        stream=parsed[1] if parsed else None
        if not isinstance(stream,dict) or stream.get('/Type')!='/XRef' or '_stream' not in stream:raise DwgError('PDF_XREF_STREAM_INVALID')
        data=self.decode(stream);widths=[int(w) for w in stream.get('/W',[])]
        if len(widths)<3 or any(not 0<=w<=8 for w in widths):raise DwgError('PDF_XREF_STREAM_INVALID')
        index=stream.get('/Index',[0,stream.get('/Size',0)]);row=sum(widths);position=0
        for start,count in zip(index[::2],index[1::2]):
            for k in range(int(count)):
                if position+row>len(data):break
                fields=[];p=position
                for w in widths:fields.append(int.from_bytes(data[p:p+w],'big') if w else None);p+=w
                position+=row;kind=1 if fields[0] is None else fields[0];identifier=int(start)+k
                if kind==1 and fields[1]:self.offsets.setdefault(identifier,(fields[1],fields[2] or 0))
                elif kind==2:self.offsets.setdefault(identifier,('packed',fields[1],fields[2] or 0))
        return stream
    def scan(self):
        if self.scanned is None:
            self.scanned={}
            for m in re.finditer(rb'(?<![0-9])(\d{1,10})\s+(\d{1,5})\s+obj\b',self.data):self.scanned[int(m[1])]=m.start()
        return self.scanned
    def reconstruct(self):
        self.offsets={k:(v,None) for k,v in self.scan().items()};trailers=[]
        for m in reversed(list(re.finditer(rb'trailer\s*<<',self.data))):
            try:trailer=Parser(self.data,m.end()-2).value()
            except DwgError:continue
            if isinstance(trailer,dict):trailers.append(trailer)
        for m in reversed(list(re.finditer(rb'/Type\s*/XRef\b',self.data))):
            starts=[v for v in self.scanned.values() if v<m.start()]
            if starts:
                try:trailers.append(self.stream_section(max(starts)))
                except DwgError:continue
        return trailers
    def parse_at(self,offset,expected=None):
        parser=Parser(self.data,offset);a,b,c=parser.token(),parser.token(),parser.token()
        if not (a and a[0]=='n' and b and b[0]=='n' and c==('k',b'obj')) or (expected is not None and a[1]!=expected):return None
        value=parser.value()
        if isinstance(value,dict):
            t=parser.token()
            if t==('k',b'stream'):
                p=parser.position
                if self.data[p:p+2]==b'\r\n':p+=2
                elif self.data[p:p+1] in (b'\r',b'\n'):p+=1
                length=self.resolve(value.get('/Length'));end=p+length if isinstance(length,int) and length>=0 else -1
                if end<0 or end>len(self.data) or not re.match(rb'\s*endstream',self.data[end:end+64]):
                    found=self.data.find(b'endstream',p)
                    if found<0:raise DwgError('PDF_STREAM_LENGTH_INVALID')
                    end=found-(2 if self.data[found-2:found]==b'\r\n' else 1 if self.data[found-1:found] in (b'\r',b'\n') else 0)
                    self.issues.add('PDF_STREAM_LENGTH_REPAIRED')
                value['_stream']=self.data[p:max(p,end)]
        return a[1],value
    def resolve(self,value):
        for _ in range(32):
            if not (isinstance(value,tuple) and len(value)==3 and value[0]=='ref'):return value
            value=self.object(value[1])
        raise DwgError('PDF_REFERENCE_CHAIN_LIMIT')
    def object(self,identifier):
        if identifier in self.cache:return self.cache[identifier]
        self.cache[identifier]=None;entry=self.offsets.get(identifier);value=None
        if entry is None:self.issues.add('PDF_OBJECT_MISSING');return None
        if entry[0]=='packed':value=self.unpack(entry[1],identifier)
        else:
            parsed=self.parse_at(entry[0],identifier)
            if parsed is None:
                at=self.scan().get(identifier)
                parsed=self.parse_at(at,identifier) if at is not None else None
                if parsed:self.issues.add('PDF_XREF_OFFSET_REPAIRED')
            value=parsed[1] if parsed else None
            if parsed is None:self.issues.add('PDF_OBJECT_UNREADABLE')
        self.cache[identifier]=value;return value
    def unpack(self,number,identifier):
        table=self.packed.get(number)
        if table is None:
            stream=self.object(number)
            if not isinstance(stream,dict) or '_stream' not in stream:return None
            data=self.decode(stream);first=int(stream.get('/First',0));parser=Parser(data);pairs={}
            for _ in range(min(int(stream.get('/N',0)),1000000)):
                a,b=parser.token(),parser.token()
                if not a or not b or a[0]!='n' or b[0]!='n':break
                pairs.setdefault(a[1],b[1])
            table=self.packed[number]=(data,first,pairs)
        data,first,pairs=table;offset=pairs.get(identifier)
        return None if offset is None else Parser(data,first+offset).value()
    def stream(self,value):
        value=self.resolve(value)
        return self.decode(value) if isinstance(value,dict) and '_stream' in value else b''
    def decode(self,stream,limit=STREAM_LIMIT):
        data=stream.get('_stream',b'');filters=self.resolve(stream.get('/Filter'))
        filters=[] if filters is None else filters if isinstance(filters,list) else [filters]
        params=self.resolve(stream.get('/DecodeParms'));params=params if isinstance(params,list) else [params]*len(filters)
        for i,kind in enumerate(filters):data=unfilter(self.resolve(kind),data,self.resolve(params[i]) if i<len(params) else None,limit,self.issues)
        self.expanded+=len(data)
        if self.expanded>384*1024*1024:raise DwgError('PDF_DOCUMENT_EXPANSION_LIMIT')
        return data
    def first_page(self):
        stack=[(self.resolve(self.catalog.get('/Pages')),{})];seen=set()
        while stack:
            node,inherited=stack.pop()
            if not isinstance(node,dict) or id(node) in seen:continue
            seen.add(id(node))
            if len(seen)>100000:raise DwgError('PDF_PAGE_TREE_LIMIT')
            inherited={**inherited,**{k:v for k,v in node.items() if k in ('/Resources','/MediaBox','/CropBox','/Rotate')}}
            kids=self.resolve(node.get('/Kids'))
            if node.get('/Type')=='/Page' or (kids is None and '/Contents' in node):return {**inherited,**node}
            if isinstance(kids,list):stack.extend((self.resolve(kid),inherited) for kid in reversed(kids))
        raise DwgError('PDF_PAGE_MISSING')


# ------------------------------------------------------------------ geometry helpers
def affine(m,n):
    """PDF row-vector concatenation: apply m, then n."""
    return (m[0]*n[0]+m[1]*n[2],m[0]*n[1]+m[1]*n[3],m[2]*n[0]+m[3]*n[2],m[2]*n[1]+m[3]*n[3],m[4]*n[0]+m[5]*n[2]+n[4],m[4]*n[1]+m[5]*n[3]+n[5])


def matrix6(value):
    if isinstance(value,list) and len(value)==6 and all(isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) for v in value):return tuple(float(v) for v in value)
    return None


def box(value):
    if isinstance(value,list) and len(value)==4 and all(isinstance(v,(int,float)) and not isinstance(v,bool) for v in value):
        x0,y0,x1,y1=map(float,value);return [min(x0,x1),min(y0,y1),max(x0,x1),max(y0,y1)]
    return None


def dedupe(ring):
    out=[p for i,p in enumerate(ring) if i==0 or p!=ring[i-1]]
    if len(out)>1 and out[0]==out[-1]:out.pop()
    return out


def signed_area(ring):
    return sum(ring[i-1][0]*p[1]-p[0]*ring[i-1][1] for i,p in enumerate(ring))/2


def convex(ring):
    """+1/-1 for a strictly convex simple ring turning once; 0 otherwise."""
    sign=0;turn=0.
    for i in range(len(ring)):
        ax,ay=ring[i-2][0],ring[i-2][1];bx,by=ring[i-1][0],ring[i-1][1];cx,cy=ring[i][0],ring[i][1]
        ux,uy,vx,vy=bx-ax,by-ay,cx-bx,cy-by;cross=ux*vy-uy*vx;dot=ux*vx+uy*vy
        if abs(cross)<=1e-12*(abs(ux)+abs(uy))*(abs(vx)+abs(vy)):
            if dot<0:return 0
            continue
        s=1 if cross>0 else -1
        if sign and s!=sign:return 0
        sign=s;turn+=math.atan2(cross,dot)
    return sign if sign and abs(abs(turn)-2*math.pi)<1e-6 else 0


def hull(points):
    points=sorted(set(points))
    if len(points)<3:return []
    def half(sequence):
        out=[]
        for p in sequence:
            while len(out)>=2 and (out[-1][0]-out[-2][0])*(p[1]-out[-2][1])-(out[-1][1]-out[-2][1])*(p[0]-out[-2][0])<=0:out.pop()
            out.append(p)
        return out
    return half(points)[:-1]+half(points[::-1])[:-1]


def bounds(paths):
    xs=[p[0] for path in paths for p in path];ys=[p[1] for path in paths for p in path]
    return (min(xs),min(ys),max(xs),max(ys)) if xs else None


def contains(clip,area):
    """True when a box lies inside a counter-clockwise convex clip polygon."""
    corners=((area[0],area[1]),(area[2],area[1]),(area[2],area[3]),(area[0],area[3]))
    for i in range(len(clip)):
        ax,ay=clip[i-1];ex,ey=clip[i][0]-ax,clip[i][1]-ay
        for x,y in corners:
            if ex*(y-ay)-ey*(x-ax)<-1e-9*(abs(ex)+abs(ey)):return False
    return True


def clip_polygon(points,clip):
    """Sutherland-Hodgman against a counter-clockwise convex polygon."""
    output=list(points)
    for i in range(len(clip)):
        if not output:break
        ax,ay=clip[i-1];ex,ey=clip[i][0]-ax,clip[i][1]-ay;source=output;output=[]
        previous=source[-1];sp=ex*(previous[1]-ay)-ey*(previous[0]-ax)
        for point in source:
            sq=ex*(point[1]-ay)-ey*(point[0]-ax)
            if (sq>=0)!=(sp>=0):t=sp/(sp-sq);output.append((previous[0]+t*(point[0]-previous[0]),previous[1]+t*(point[1]-previous[1])))
            if sq>=0:output.append(point)
            previous,sp=point,sq
    return output


def clip_segment(p,q,clip):
    """Cyrus-Beck segment clip against a counter-clockwise convex polygon."""
    t0,t1=0.,1.;dx,dy=q[0]-p[0],q[1]-p[1]
    for i in range(len(clip)):
        ax,ay=clip[i-1];ex,ey=clip[i][0]-ax,clip[i][1]-ay
        sp=ex*(p[1]-ay)-ey*(p[0]-ax);sd=ex*dy-ey*dx
        if sd==0:
            if sp<0:return None
            continue
        t=-sp/sd
        if sd>0:t0=max(t0,t)
        else:t1=min(t1,t)
        if t0>t1:return None
    return (p if t0==0 else (p[0]+t0*dx,p[1]+t0*dy)),(q if t1==1 else (p[0]+t1*dx,p[1]+t1*dy))


def dashed(points,pattern,phase):
    """On-pieces of a polyline; dash lengths and phase are already page lengths."""
    if len(pattern)%2:pattern=pattern*2
    total=sum(pattern)
    if total<=1e-9 or any(v<0 for v in pattern):return [points]
    phase%=total;index=0
    while phase>=pattern[index]:phase-=pattern[index];index=(index+1)%len(pattern)
    remaining=pattern[index]-phase;on=index%2==0;current=[points[0]] if on else None;pieces=[];count=0
    for a,b in zip(points,points[1:]):
        length=math.dist(a,b);position=0.
        while length-position>remaining:
            position+=remaining;t=position/length;p=(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]))
            if on:current.append(p);pieces.append(current);current=None
            else:current=[p]
            on=not on;index=(index+1)%len(pattern);remaining=pattern[index];count+=1
            if count>400000:raise DwgError('PDF_DASH_LIMIT')
        remaining-=length-position
        if on:current.append(b)
    if on and current and len(current)>1:pieces.append(current)
    return pieces


def trapezoids(rings,rule,budget):
    """Exact scanline trapezoids of any closed rings under nonzero/even-odd filling."""
    edges=[]
    for ring in rings:
        for i in range(len(ring)):
            x0,y0=ring[i-1][0],ring[i-1][1];x1,y1=ring[i][0],ring[i][1]
            if y0<y1:edges.append((y0,y1,x0,(x1-x0)/(y1-y0),x1,1))
            elif y0>y1:edges.append((y1,y0,x1,(x0-x1)/(y0-y1),x0,-1))
    if not edges:return []
    edges.sort(key=lambda e:e[0]);levels=sorted({e[0] for e in edges}|{e[1] for e in edges})
    def x(e,y):return e[4] if y==e[1] else e[2] if y==e[0] else e[2]+(y-e[0])*e[3]
    inside=(lambda w:w!=0) if rule=='nonzero' else (lambda w:w&1)
    result=[];active=[];k=0;opened={}
    def emit(ya,yb,spans):
        nonlocal opened
        current={};winding=0;left=None
        for xa,xb,e in spans:
            was=inside(winding);winding+=e[5]
            if not was and inside(winding):left=(xa,xb,e)
            elif was and not inside(winding) and left:
                key=(id(left[2]),id(e));previous=opened.pop(key,None)
                if previous and previous[3]==ya:previous[3:6]=[yb,left[1],xb];current[key]=previous
                else:current[key]=[ya,left[0],xa,yb,left[1],xb]
                left=None
        result.extend(opened.values());opened=current
    for ya,yb in zip(levels,levels[1:]):
        while k<len(edges) and edges[k][0]<=ya:active.append(edges[k]);k+=1
        active=[e for e in active if e[1]>ya]
        budget[0]-=len(active)+1
        if budget[0]<0:raise DwgError('PDF_FILL_COMPLEXITY_LIMIT')
        if not active:result.extend(opened.values());opened={};continue
        spans=sorted(((x(e,ya),x(e,yb),e) for e in active),key=lambda s:s[0]+s[1])
        if all(spans[i][0]<=spans[i+1][0] and spans[i][1]<=spans[i+1][1] for i in range(len(spans)-1)):emit(ya,yb,spans);continue
        cuts=set()
        for i in range(len(spans)):
            for j in range(i+1,len(spans)):
                a,b=spans[i],spans[j];denominator=(b[0]-a[0])-(b[1]-a[1])
                if denominator and ((b[0]-a[0])*(b[1]-a[1])<0):
                    t=(b[0]-a[0])/denominator
                    if 0<t<1:cuts.add(ya+t*(yb-ya))
            budget[0]-=len(spans)
            if budget[0]<0:raise DwgError('PDF_FILL_COMPLEXITY_LIMIT')
        stops=[ya,*sorted(c for c in cuts if ya<c<yb),yb]
        for sa,sb in zip(stops,stops[1:]):
            if sb>sa:emit(sa,sb,sorted(((x(e,sa),x(e,sb),e) for e in active),key=lambda s:s[0]+s[1]))
    result.extend(opened.values())
    return result


def trapezoid_triangles(items):
    triangles=[]
    for ya,lxa,rxa,yb,lxb,rxb in items:
        a,b,c,d=(lxa,ya),(rxa,ya),(rxb,yb),(lxb,yb)
        if rxa-lxa>1e-12:triangles.extend((a,b,c))
        if rxb-lxb>1e-12:triangles.extend((a,c,d))
    return triangles


def clusters(rings):
    """Rings whose bounding boxes touch are filled together; others independently."""
    boxes=[bounds([ring]) for ring in rings];parents=list(range(len(rings)))
    def root(i):
        while parents[i]!=i:parents[i]=parents[parents[i]];i=parents[i]
        return i
    active=[]
    for i in sorted(range(len(rings)),key=lambda i:boxes[i][0]):
        current=boxes[i];active=[j for j in active if boxes[j][2]>=current[0]]
        for j in active:
            if boxes[j][1]<=current[3] and boxes[j][3]>=current[1]:parents[root(j)]=root(i)
        active.append(i)
    groups={}
    for i,ring in enumerate(rings):groups.setdefault(root(i),[]).append(ring)
    return list(groups.values())


def disjoint_minority(rings,signs):
    """Convex nonzero rings equal their union unless opposite windings overlap."""
    major=1 if signs.count(1)>=signs.count(-1) else -1;minority=[i for i,s in enumerate(signs) if s!=major]
    if not minority:return True
    if len(minority)>2000:return False
    boxes=[bounds([r]) for r in rings]
    for i in minority:
        # Source coordinates are rounded (often 1e-5 pt): ignore sliver overlaps
        # far below a device pixel, which shared edges produce after rounding.
        a=boxes[i];clip=rings[i] if signs[i]>0 else rings[i][::-1];tolerance=max(1e-4,1e-3*abs(signed_area(rings[i])))
        for j,b in enumerate(boxes):
            if signs[j]==major and b[0]<a[2] and b[2]>a[0] and b[1]<a[3] and b[3]>a[1]:
                overlap=clip_polygon(rings[j],clip)
                if len(overlap)>=3 and abs(signed_area(overlap))>tolerance:return False
    return True


def fill_triangles(rings,rule='nonzero',limit=4000000):
    """Triangles covering exactly the rule's interior of closed rings."""
    rings=[r for r in (dedupe([(p[0],p[1]) for p in ring]) for ring in rings) if len(r)>=3]
    # Collinear triangles cover nothing under either rule.
    rings=[r for r in rings if len(r)>3 or abs(signed_area(r))>1e-12*max(abs(v) for p in r for v in p)**2]
    if not rings:return []
    signs=[convex(r) for r in rings]
    if all(signs) and (len(rings)==1 or rule=='nonzero' and disjoint_minority(rings,signs)):
        return [v for r in rings for i in range(1,len(r)-1) for v in (r[0],r[i],r[i+1])]
    budget=[limit];triangles=[]
    for group in clusters(rings):
        if len(group)==1 and convex(group[0]):r=group[0];triangles.extend(v for i in range(1,len(r)-1) for v in (r[0],r[i],r[i+1]));continue
        triangles.extend(trapezoid_triangles(trapezoids(group,rule,budget)))
    return triangles


def fill_area(rings,rule='nonzero',limit=4000000):
    rings=[r for r in (dedupe([(p[0],p[1]) for p in ring]) for ring in rings) if len(r)>=3]
    return sum((yb-ya)*((rxa-lxa)+(rxb-lxb))/2 for ya,lxa,rxa,yb,lxb,rxb in trapezoids(rings,rule,[limit])) if rings else 0.


# ------------------------------------------------------------------ colour
def components(space):
    return {'gray':1,'rgb':3,'cmyk':4,'lab':3,'indexed':1}.get(space[0],space[1] if space[0]=='sep' else 0)


def initial(space):
    kind=space[0]
    if kind=='cmyk':return [0.,0.,0.,1.]
    if kind=='sep':return [1.]*space[1]
    if kind=='pattern':return None
    return [0.]*components(space)


def lab_rgb(values,white):
    lightness,a,b=(list(values)+[0.,0.,0.])[:3];fy=(lightness+16)/116;fx,fz=fy+a/500,fy-b/200
    def g(t):return t**3 if t>6/29 else 3*(6/29)**2*(t-4/29)
    x,y,z=white[0]*g(fx),white[1]*g(fy),white[2]*g(fz)
    def gamma(c):c=max(0.,c);return 12.92*c if c<=.0031308 else 1.055*c**(1/2.4)-.055
    return (gamma(3.2406*x-1.5372*y-.4986*z),gamma(-.9689*x+1.8758*y+.0415*z),gamma(.0557*x-.2040*y+1.0570*z))


def to_rgb(space,values):
    kind=space[0];values=list(values or [])
    if kind=='gray':g=values[0] if values else 0.;return (g,g,g)
    if kind=='rgb':return tuple((values+[0.,0.,0.])[:3])
    if kind=='cmyk':c,m,y,k=(values+[0.,0.,0.,1.])[:4];return ((1-c)*(1-k),(1-m)*(1-k),(1-y)*(1-k))
    if kind=='lab':return lab_rgb(values,space[1])
    if kind=='indexed':
        base,high,lookup=space[1:];n=components(base);i=int(max(0,min(high,round(values[0] if values else 0))))
        chunk=lookup[i*n:i*n+n]
        if len(chunk)!=n:return (0.,0.,0.)
        if base[0]=='lab':ranges=[(0,100),*base[2]];return to_rgb(base,[lo+(hi-lo)*v/255 for v,(lo,hi) in zip(chunk,ranges)])
        return to_rgb(base,[v/255 for v in chunk])
    if kind=='sep':
        if space[4]=='none':return None
        if space[4]=='all':t=max(values or [1.]);return (1-t,1-t,1-t)
        out=space[3](values) if space[3] else None
        if not out:t=max(values or [1.]);return (1-t,1-t,1-t)
        return to_rgb(space[2],out)
    return (0.,0.,0.)


def pack(rgb):
    return None if rgb is None else sum(round(max(0.,min(1.,float(v)))*255)<<s for v,s in zip(rgb,(16,8,0)))


def postscript(code):
    """Bounded PDF type-4 calculator function."""
    tokens=re.findall(rb'[{}]|[^\s{}]+',code)
    def parse(i):
        out=[]
        while i<len(tokens):
            t=tokens[i];i+=1
            if t==b'{':block,i=parse(i);out.append(block)
            elif t==b'}':return out,i
            else:
                try:out.append(float(t))
                except ValueError:out.append(t.decode('latin1'))
        return out,i
    program,_=parse(0);program=program[0] if len(program)==1 and isinstance(program[0],list) else program
    unary={'abs':abs,'neg':lambda a:-a,'ceiling':math.ceil,'floor':math.floor,'round':lambda a:math.floor(a+.5),'truncate':math.trunc,
        'sqrt':lambda a:math.sqrt(max(0,a)),'sin':lambda a:math.sin(math.radians(a)),'cos':lambda a:math.cos(math.radians(a)),
        'ln':lambda a:math.log(a) if a>0 else 0.,'log':lambda a:math.log10(a) if a>0 else 0.,'cvi':math.trunc,'cvr':float,'not':lambda a:(not a) if isinstance(a,bool) else ~int(a)}
    binary={'add':lambda a,b:a+b,'sub':lambda a,b:a-b,'mul':lambda a,b:a*b,'div':lambda a,b:a/b if b else 0.,'idiv':lambda a,b:int(a)//int(b) if int(b) else 0,
        'mod':lambda a,b:int(a)%int(b) if int(b) else 0,'exp':lambda a,b:a**b if a or b>0 else 0.,'atan':lambda a,b:math.degrees(math.atan2(a,b))%360,
        'eq':lambda a,b:a==b,'ne':lambda a,b:a!=b,'gt':lambda a,b:a>b,'ge':lambda a,b:a>=b,'lt':lambda a,b:a<b,'le':lambda a,b:a<=b,
        'and':lambda a,b:(a and b) if isinstance(a,bool) else int(a)&int(b),'or':lambda a,b:(a or b) if isinstance(a,bool) else int(a)|int(b),
        'xor':lambda a,b:(a!=b) if isinstance(a,bool) else int(a)^int(b),'bitshift':lambda a,b:int(a)<<int(b) if b>=0 else int(a)>>-int(b)}
    def run(block,stack,budget):
        for item in block:
            budget[0]-=1
            if budget[0]<0 or len(stack)>100:raise DwgError('PDF_FUNCTION_LIMIT')
            if isinstance(item,(float,list)):stack.append(item);continue
            if item in unary:stack.append(unary[item](stack.pop()))
            elif item in binary:b=stack.pop();a=stack.pop();stack.append(binary[item](a,b))
            elif item=='true':stack.append(True)
            elif item=='false':stack.append(False)
            elif item=='dup':stack.append(stack[-1])
            elif item=='pop':stack.pop()
            elif item=='exch':stack[-1],stack[-2]=stack[-2],stack[-1]
            elif item=='copy':n=int(stack.pop());stack.extend(stack[len(stack)-n:] if n else [])
            elif item=='index':n=int(stack.pop());stack.append(stack[-1-n])
            elif item=='roll':
                j=int(stack.pop());n=int(stack.pop())
                if n:part=stack[-n:];j%=n;stack[-n:]=part[-j:]+part[:-j] if j else part
            elif item=='if':block_true=stack.pop();condition=stack.pop();run(block_true,stack,budget) if condition else None
            elif item=='ifelse':block_false=stack.pop();block_true=stack.pop();run(block_true if stack.pop() else block_false,stack,budget)
            else:raise DwgError('PDF_FUNCTION_OPERATOR_UNSUPPORTED')
    def evaluate(values):
        stack=list(values);run(program,stack,[100000]);return [float(v) for v in stack]
    return evaluate


# ------------------------------------------------------------------ fonts and text
def glyph_names():
    """Adobe glyph names for Latin/Greek letters derived from Unicode names."""
    import unicodedata
    table={}
    marks={'ACUTE':'acute','GRAVE':'grave','CIRCUMFLEX':'circumflex','TILDE':'tilde','DIAERESIS':'dieresis','RING ABOVE':'ring','CEDILLA':'cedilla','CARON':'caron',
        'MACRON':'macron','BREVE':'breve','OGONEK':'ogonek','DOT ABOVE':'dotaccent','DOUBLE ACUTE':'hungarumlaut','DOT BELOW':'dotbelow','HOOK ABOVE':'hookabove','HORN':'horn','STROKE':'slash','COMMA BELOW':'commaaccent'}
    for code in [*range(0xc0,0x250),*range(0x1e00,0x1f00)]:
        label=unicodedata.name(chr(code),'');m=re.fullmatch(r'LATIN (CAPITAL|SMALL) LETTER ([A-Z]) WITH (.+)',label)
        if m:
            parts=[marks.get(p) for p in m[3].split(' AND ')]
            if all(parts):table.setdefault((m[2] if m[1]=='CAPITAL' else m[2].lower())+''.join(parts),chr(code))
    for code in range(0x391,0x3ca):
        label=unicodedata.name(chr(code),'');m=re.fullmatch(r'GREEK (CAPITAL|SMALL) LETTER ([A-Z]+)',label)
        if m:table.setdefault(m[2].capitalize() if m[1]=='CAPITAL' else m[2].lower(),chr(code))
    names=('space exclam quotedbl numbersign dollar percent ampersand quotesingle parenleft parenright asterisk plus comma hyphen period slash zero one two three four five six seven eight nine colon semicolon less equal greater question at '
        +' '.join('ABCDEFGHIJKLMNOPQRSTUVWXYZ')+' bracketleft backslash bracketright asciicircum underscore grave '+' '.join('abcdefghijklmnopqrstuvwxyz')+' braceleft bar braceright asciitilde').split()
    table.update({n:chr(0x20+i) for i,n in enumerate(names)})
    upper=('Euro . quotesinglbase florin quotedblbase ellipsis dagger daggerdbl circumflex perthousand Scaron guilsinglleft OE . Zcaron . . quoteleft quoteright quotedblleft quotedblright bullet endash emdash tilde trademark scaron guilsinglright oe . zcaron Ydieresis '
        'nbspace exclamdown cent sterling currency yen brokenbar section dieresis copyright ordfeminine guillemotleft logicalnot sfthyphen registered macron degree plusminus twosuperior threesuperior acute mu paragraph periodcentered cedilla onesuperior ordmasculine guillemotright onequarter onehalf threequarters questiondown '
        'Agrave Aacute Acircumflex Atilde Adieresis Aring AE Ccedilla Egrave Eacute Ecircumflex Edieresis Igrave Iacute Icircumflex Idieresis Eth Ntilde Ograve Oacute Ocircumflex Otilde Odieresis multiply Oslash Ugrave Uacute Ucircumflex Udieresis Yacute Thorn germandbls '
        'agrave aacute acircumflex atilde adieresis aring ae ccedilla egrave eacute ecircumflex edieresis igrave iacute icircumflex idieresis eth ntilde ograve oacute ocircumflex otilde odieresis divide oslash ugrave uacute ucircumflex udieresis yacute thorn ydieresis').split()
    for i,n in enumerate(upper):
        if n!='.':table[n]=bytes([0x80+i]).decode('cp1252',errors='replace')
    table.update({'quoteright':'’','quoteleft':'‘','fi':'ﬁ','fl':'ﬂ','fraction':'⁄','dotlessi':'ı','Lslash':'Ł','lslash':'ł','breve':'˘','dotaccent':'˙',
        'ring':'˚','ogonek':'˛','caron':'ˇ','hungarumlaut':'˝','minus':'−','emptyset':'∅','Delta':'∆','Omega':'Ω','infinity':'∞','notequal':'≠',
        'lessequal':'≤','greaterequal':'≥','approxequal':'≈','radical':'√','summation':'∑','product':'∏','integral':'∫','partialdiff':'∂','Dcroat':'Đ',
        'dcroat':'đ','Ohorn':'Ơ','ohorn':'ơ','Uhorn':'Ư','uhorn':'ư','diameter':'⌀','periodcentered':'·','space':' ','uni00A0':' '})
    return table


GLYPHS=None
STANDARD_UPPER={0xa1:'exclamdown',0xa2:'cent',0xa3:'sterling',0xa4:'fraction',0xa5:'yen',0xa6:'florin',0xa7:'section',0xa8:'currency',0xa9:'quotesingle',0xaa:'quotedblleft',0xab:'guillemotleft',
    0xac:'guilsinglleft',0xad:'guilsinglright',0xae:'fi',0xaf:'fl',0xb1:'endash',0xb2:'dagger',0xb3:'daggerdbl',0xb4:'periodcentered',0xb6:'paragraph',0xb7:'bullet',0xb8:'quotesinglbase',
    0xb9:'quotedblbase',0xba:'quotedblright',0xbb:'guillemotright',0xbc:'ellipsis',0xbd:'perthousand',0xbf:'questiondown',0xc1:'grave',0xc2:'acute',0xc3:'circumflex',0xc4:'tilde',0xc5:'macron',
    0xc6:'breve',0xc7:'dotaccent',0xc8:'dieresis',0xca:'ring',0xcb:'cedilla',0xcd:'hungarumlaut',0xce:'ogonek',0xcf:'caron',0xd0:'emdash',0xe1:'AE',0xe3:'ordfeminine',0xe8:'Lslash',0xe9:'Oslash',
    0xea:'OE',0xeb:'ordmasculine',0xf1:'ae',0xf5:'dotlessi',0xf8:'lslash',0xf9:'oslash',0xfa:'oe',0xfb:'germandbls'}


def glyph_unicode(glyph):
    global GLYPHS
    if GLYPHS is None:GLYPHS=glyph_names()
    glyph=glyph[1:] if glyph.startswith('/') else glyph
    if glyph in GLYPHS:return GLYPHS[glyph]
    base=glyph.split('.',1)[0]
    if base in GLYPHS:return GLYPHS[base]
    if '_' in base:
        parts=[glyph_unicode(p) for p in base.split('_')]
        return ''.join(parts) if all(parts) else None
    m=re.fullmatch(r'uni((?:[0-9A-F]{4})+)',base)
    if m:return ''.join(chr(int(m[1][i:i+4],16)) for i in range(0,len(m[1]),4))
    m=re.fullmatch(r'u([0-9A-F]{4,6})',base)
    if m and int(m[1],16)<0x110000:return chr(int(m[1],16))
    return None


def base_encoding(label):
    if label=='/WinAnsiEncoding':return {c:bytes([c]).decode('cp1252') for c in range(32,256) if c not in (0x81,0x8d,0x8f,0x90,0x9d)}
    if label=='/MacRomanEncoding':return {c:bytes([c]).decode('mac_roman') for c in range(32,256)}
    table={c:chr(c) for c in range(32,127)};table.update({0x27:'’',0x60:'‘'})
    table.update({c:glyph_unicode(n) for c,n in STANDARD_UPPER.items()})
    return table


def parse_cmap(data):
    """Codespace ranges, Unicode (bf) and CID maps of an embedded CMap stream."""
    parser=Parser(data);result={'ranges':[],'unicode':{},'cids':{}}
    def code(value):return int.from_bytes(value,'big') if isinstance(value,bytes) else None
    def unicode(value):
        if isinstance(value,bytes):return value.decode('utf-16-be',errors='replace') if len(value)%2==0 else value.decode('latin1')
        if isinstance(value,str) and value.startswith('/'):return glyph_unicode(value)
        return None
    while True:
        t=parser.token()
        if t is None:return result
        if t[0]!='k':continue
        word=t[1]
        if word in (b'begincodespacerange',b'beginbfchar',b'beginbfrange',b'begincidchar',b'begincidrange'):
            items=[]
            while True:
                save=parser.position;t=parser.token()
                if t is None or t[0]=='k':break
                parser.position=save;items.append(parser.value())
                if len(items)>300000:raise DwgError('PDF_CMAP_LIMIT')
            if word==b'begincodespacerange':
                result['ranges'].extend((len(a),a,b) for a,b in zip(items[::2],items[1::2]) if isinstance(a,bytes) and isinstance(b,bytes) and len(a)==len(b) and a)
            elif word==b'beginbfchar':
                for a,b in zip(items[::2],items[1::2]):
                    if code(a) is not None and unicode(b) is not None:result['unicode'][code(a)]=unicode(b)
            elif word==b'beginbfrange':
                for a,b,c in zip(items[::3],items[1::3],items[2::3]):
                    low,high=code(a),code(b)
                    if low is None or high is None or high<low or high-low>65535:continue
                    if isinstance(c,list):
                        for k,value in enumerate(c[:high-low+1]):
                            if unicode(value) is not None:result['unicode'][low+k]=unicode(value)
                    elif isinstance(c,bytes) and c:
                        start=int.from_bytes(c,'big')
                        for k in range(high-low+1):result['unicode'][low+k]=unicode((start+k).to_bytes(len(c),'big',signed=False) if start+k<1<<(8*len(c)) else c)
            elif word==b'begincidchar':
                for a,b in zip(items[::2],items[1::2]):
                    if code(a) is not None and isinstance(b,int):result['cids'][code(a)]=b
            else:
                for a,b,c in zip(items[::3],items[1::3],items[2::3]):
                    low,high=code(a),code(b)
                    if low is not None and high is not None and isinstance(c,int) and 0<=high-low<=65535:
                        for k in range(high-low+1):result['cids'][low+k]=c+k


def family_of(label,flags=0):
    lower=label.lower()
    if flags&1 or any(k in lower for k in ('courier','mono','consol')):return 'Courier New'
    if (flags&2 or any(k in lower for k in ('times','serif','roman','georgia','garamond','minion','cambria','bookman','palatino','century'))) and 'sans' not in lower:return 'Times New Roman'
    return 'Arial'


def cap_ratio(family):
    from .text_layout import font
    face,_,_=font(family)
    return face.cap/face.units if face else 1/1.4


def system_advance(family,char):
    from .text_layout import font
    face,_,_=font(family)
    return face.advance(char)/face.units if face and char else .5


class Font:
    def __init__(self,reader,obj):
        resolve=reader.doc.resolve;self.subtype=obj.get('/Subtype');label=text_string(resolve(obj.get('/BaseFont','')) or '')
        self.name=label.split('+',1)[-1];self.type3=self.subtype=='/Type3';self.composite=self.subtype=='/Type0'
        self.widths={};self.default=0.;self.unicode={};self.encoding={};self.names={};self.ranges=None;self.cids=None
        self.ucs=False;self.vertical=False;self.matrix=(.001,0.,0.,.001,0.,0.);self.procs=None;self.resources=None;self.measured=True;self.guessed=False
        mapping=resolve(obj.get('/ToUnicode'))
        if isinstance(mapping,dict) and '_stream' in mapping:
            try:self.unicode=parse_cmap(reader.doc.decode(mapping))['unicode']
            except DwgError:reader.issue('PDF_TOUNICODE_INVALID')
        if self.composite:
            encoding=resolve(obj.get('/Encoding'))
            if isinstance(encoding,str):self.vertical=encoding.endswith('-V');self.ucs=('UCS2' in encoding or 'UTF16' in encoding or 'UTF32' in encoding)
            elif isinstance(encoding,dict) and '_stream' in encoding:
                try:cmap=parse_cmap(reader.doc.decode(encoding));self.ranges=cmap['ranges'] or None;self.cids=cmap['cids'] or None
                except DwgError:reader.issue('PDF_CMAP_INVALID')
                self.vertical=bool(resolve(encoding.get('/WMode',0)))
            descendants=resolve(obj.get('/DescendantFonts'));child=resolve(descendants[0]) if isinstance(descendants,list) and descendants else {}
            child=child if isinstance(child,dict) else {}
            descriptor=resolve(child.get('/FontDescriptor'));descriptor=descriptor if isinstance(descriptor,dict) else {}
            self.default=float(resolve(child.get('/DW',1000)) or 0)/1000;table=resolve(child.get('/W')) or [];i=0
            while i<len(table):
                first=resolve(table[i]);second=resolve(table[i+1]) if i+1<len(table) else None
                if isinstance(second,list):
                    for k,w in enumerate(second):self.widths[int(first)+k]=float(resolve(w))/1000
                    i+=2
                elif i+2<len(table) and isinstance(first,(int,float)) and isinstance(second,(int,float)):
                    for c in range(int(first),min(int(second),int(first)+65535)+1):self.widths[c]=float(resolve(table[i+2]))/1000
                    i+=3
                else:break
            if not label:self.name=text_string(resolve(child.get('/BaseFont','')) or '').split('+',1)[-1]
        else:
            descriptor=resolve(obj.get('/FontDescriptor'));descriptor=descriptor if isinstance(descriptor,dict) else {}
            if self.type3:
                self.matrix=matrix6(resolve(obj.get('/FontMatrix'))) or self.matrix;self.procs=resolve(obj.get('/CharProcs'));self.resources=resolve(obj.get('/Resources'))
            scale=self.matrix[0] if self.type3 else .001
            first=resolve(obj.get('/FirstChar',0));first=int(first) if isinstance(first,(int,float)) else 0;widths=resolve(obj.get('/Widths'))
            if isinstance(widths,list):self.widths={first+i:float(resolve(w) or 0)*scale for i,w in enumerate(widths)}
            else:self.measured=False
            self.default=float(resolve(descriptor.get('/MissingWidth',0)) or 0)*scale
            encoding=resolve(obj.get('/Encoding'));differences=[]
            if isinstance(encoding,dict):differences=resolve(encoding.get('/Differences')) or [];encoding=encoding.get('/BaseEncoding')
            symbolic=bool(int(resolve(descriptor.get('/Flags',0)) or 0)&4)
            self.encoding=base_encoding(encoding if encoding in ('/WinAnsiEncoding','/MacRomanEncoding','/StandardEncoding') else '/WinAnsiEncoding' if self.subtype=='/TrueType' else '/StandardEncoding')
            if symbolic and not self.unicode and not differences and encoding is None:self.guessed=True
            code=0
            for item in differences:
                item=resolve(item)
                if isinstance(item,(int,float)):code=int(item)
                elif isinstance(item,str):
                    self.names[code]=item;value=glyph_unicode(item)
                    if value:self.encoding[code]=value
                    else:self.encoding.pop(code,None)
                    code+=1
            if self.type3 and not self.names:self.names={c:'/'+self.encoding[c] for c in self.encoding}
        flags=int(resolve(descriptor.get('/Flags',0)) or 0) if isinstance(descriptor,dict) else 0
        self.family=family_of(self.name,flags&1|(flags&2))
    def split(self,data):
        if not self.composite:return [(c,1) for c in data]
        if not self.ranges:return [(int.from_bytes(data[i:i+2],'big'),2) for i in range(0,len(data)-1,2)]
        out=[];i=0
        while i<len(data):
            for size in (1,2,3,4):
                part=data[i:i+size]
                if len(part)==size and any(n==size and all(lo<=v<=hi for v,lo,hi in zip(part,low,high)) for n,low,high in self.ranges):break
            else:size=min(2,len(data)-i)
            out.append((int.from_bytes(data[i:i+size],'big'),size));i+=size
        return out
    def width(self,code,char):
        cid=self.cids.get(code,code) if self.cids else code
        if cid in self.widths:return self.widths[cid]
        if not self.composite and not self.measured and not self.type3:return system_advance(self.family,char)
        return self.default
    def text(self,code):
        value=self.unicode.get(code)
        if value is None:
            if self.composite:value=chr(code) if self.ucs and code<0x110000 else None
            else:value=self.encoding.get(code)
        if value is None or not value.strip(' ') and value!=' ':return None
        return ''.join(c if c>=' ' else ' ' for c in value if c!='\x00') or None


def escape_text(text):
    text=text.replace('\\','\\\\').replace('{','\\{').replace('}','\\}')
    return text.replace('%','\\U+0025') if '%%' in text else text


# ------------------------------------------------------------------ interpreter
class Pairs(list):
    """Key/value items of an inline dictionary operand until '>>'."""


class State:
    __slots__=('ctm','clip','region','stroke','fill','scs','fcs','sa','fa','width','cap','join','dash','phase','font','size','tc','tw','th','tl','tr','rise')
    def copy(self):
        other=State.__new__(State)
        for k in State.__slots__:setattr(other,k,getattr(self,k))
        return other


EMBEDDED_LAYER='\x00cad-native-embedded'


class Reader:
    def __init__(self,document,embedded=(),frame=None):
        self.embedded=set(embedded);self.present={};self.page_scale=1.
        self.doc=document;page=self.page=document.first_page();resolve=document.resolve;self.counts={}
        self.layers={'PDF':{'id':'PDF','name':'PDF'}};self.entities=[];self.vertices=0;self.batch=None;self.painted=0;self.operators=0
        self.fonts={};self.functions={};self.run=None;self.subpaths=[];self.cur=None;self.start=None;self.pending=None
        self.marked=[];self.layer='PDF';self.hidden=False;self.forms=set();self.uncolored=False;self.tm=self.tlm=None;self.stack=[]
        media=box(resolve(page.get('/MediaBox'))) or [0.,0.,612.,792.];crop=box(resolve(page.get('/CropBox'))) or media
        crop=[max(crop[0],media[0]),max(crop[1],media[1]),min(crop[2],media[2]),min(crop[3],media[3])]
        if crop[2]<=crop[0] or crop[3]<=crop[1]:crop=media
        rotate=resolve(page.get('/Rotate',0));rotate=int(round(rotate/90))%4*90 if isinstance(rotate,(int,float)) and not isinstance(rotate,bool) else 0
        unit=resolve(page.get('/UserUnit',1.));unit=float(unit) if isinstance(unit,(int,float)) and not isinstance(unit,bool) and 0<unit<=75000 else 1.
        x0,y0,x1,y1=crop;w,h=x1-x0,y1-y0
        base={0:(1.,0.,0.,1.,-x0,-y0),90:(0.,-1.,1.,0.,-y0,x0+w),180:(-1.,0.,0.,-1.,x0+w,y0+h),270:(0.,1.,-1.,0.,y0+h,-x0)}[rotate]
        self.base=tuple(v*unit for v in base)
        if frame:
            # CAD Native plot frame: page points back to drawing units for re-import.
            scale,ox,oy=frame;self.page_scale=scale;self.base=affine(self.base,(1/scale,0.,0.,1/scale,-ox/scale,-oy/scale))
        width,height=((w,h) if rotate in (0,180) else (h,w));width*=unit;height*=unit
        self.info={'mediaBox':media,'cropBox':crop,'rotate':rotate,'userUnit':unit,'size':[width,height]}
        def corners(b):return {(round(x,3),round(y,3)) for x,y in (self.point(self.base,p) for p in ((b[0],b[1]),(b[2],b[1]),(b[2],b[3]),(b[0],b[3])))}
        self.paper=[corners(media),corners(crop)]
        gs=self.gs=State();gs.ctm=self.base;gs.clip=[(0.,0.),(width,0.),(width,height),(0.,height)];gs.region=None
        gs.stroke=gs.fill=0;gs.scs=gs.fcs=('gray',);gs.sa=gs.fa=1.;gs.width=1.;gs.cap='butt';gs.join='miter';gs.dash=();gs.phase=0.
        gs.font=None;gs.size=0.;gs.tc=gs.tw=gs.tl=gs.rise=0.;gs.th=1.;gs.tr=0
        self.off=set();properties=resolve(document.catalog.get('/OCProperties'))
        if isinstance(properties,dict):
            config=resolve(properties.get('/D'));config=config if isinstance(config,dict) else {}
            def refs(value):value=resolve(value);return {v[1] for v in value if isinstance(v,tuple)} if isinstance(value,list) else set()
            self.off=refs(config.get('/OFF'))
            if config.get('/BaseState')=='/OFF':self.off|=refs(properties.get('/OCGs'))-refs(config.get('/ON'))
    @staticmethod
    def point(m,p):return (m[0]*p[0]+m[2]*p[1]+m[4],m[1]*p[0]+m[3]*p[1]+m[5])
    def issue(self,code,count=1):self.counts[code]=self.counts.get(code,0)+count
    # ---------------------------------------------------------------- content loop
    def execute(self,data,resources,depth=0):
        if depth>24:self.issue('PDF_NESTING_LIMIT');return
        resources=resources if isinstance(resources,dict) else {};operands=[];nest=[];position=0;size=len(data);stack_base=len(self.stack)
        while position<size:
            for m in TOKEN.finditer(data,position):
                kind=m.lastgroup
                if kind=='n':
                    try:value=float(m[0])
                    except ValueError:value=0.
                    (nest[-1] if nest else operands).append(value);continue
                if kind=='name':(nest[-1] if nest else operands).append(name(m[0]));continue
                if kind=='k':
                    word=m[0]
                    if nest or word in (b'true',b'false',b'null'):
                        (nest[-1] if nest else operands).append({b'true':True,b'false':False,b'null':None}.get(word,word.decode('latin1')));continue
                    if word==b'BI':position=self.inline_image(data,m.end());operands=[];break
                    self.operators+=1
                    if self.operators>50000000:raise DwgError('PDF_OPERATOR_LIMIT')
                    self.operator(word,operands,resources,depth);operands=[];continue
                if kind=='d':
                    word=m[0]
                    if word==b'[':nest.append([])
                    elif word==b'<<':nest.append(Pairs())
                    elif word in (b']',b'>>') and nest:
                        value=nest.pop()
                        if isinstance(value,Pairs):value={k:v for k,v in zip(value[::2],value[1::2]) if isinstance(k,str)}
                        (nest[-1] if nest else operands).append(value)
                    continue
                if kind=='s':
                    try:value,position=literal(data,m.end())
                    except DwgError:self.issue('PDF_STRING_TRUNCATED');position=size;break
                    (nest[-1] if nest else operands).append(value);break
                if kind=='h':
                    (nest[-1] if nest else operands).append(hexbytes(m[0][1:-1]))
            else:position=size
        if nest:self.issue('PDF_OPERAND_NESTING_UNBALANCED')
        if len(self.stack)>stack_base:self.gs=self.stack[stack_base];del self.stack[stack_base:];self.issue('PDF_GRAPHICS_STACK_UNBALANCED')
    def operator(self,word,args,resources,depth):
        gs=self.gs
        if word==b'l':
            if len(args)>=2:
                p=self.point(gs.ctm,args[-2:])
                if self.cur is None:self.cur=[self.start or p];self.subpaths.append([self.cur,False])
                self.cur.append(p)
            return
        if word==b'm':
            if len(args)>=2:self.cur=[self.point(gs.ctm,args[-2:])];self.start=self.cur[0];self.subpaths.append([self.cur,False])
            return
        if word in (b'c',b'v',b'y'):
            if len(args)<(6 if word==b'c' else 4) or not all(isinstance(v,float) for v in args):self.issue('PDF_OPERANDS_INVALID: '+word.decode());return
            if self.cur is None:self.cur=[self.start or self.point(gs.ctm,args[-2:])];self.subpaths.append([self.cur,False])
            a=self.cur[-1];points=[self.point(gs.ctm,args[i:i+2]) for i in range(len(args)-(6 if word==b'c' else 4),len(args),2)]
            b,c,d=points if word==b'c' else (a,*points) if word==b'v' else (points[0],points[1],points[1])
            ex,ey=abs(a[0]-2*b[0]+c[0])+abs(b[0]-2*c[0]+d[0]),abs(a[1]-2*b[1]+c[1])+abs(b[1]-2*c[1]+d[1])
            steps=max(1,min(256,math.ceil(math.sqrt(.75*math.hypot(ex,ey)/FLATNESS))))
            for i in range(1,steps):
                t=i/steps;s=1-t;k0,k1,k2,k3=s*s*s,3*s*s*t,3*s*t*t,t*t*t
                self.cur.append((k0*a[0]+k1*b[0]+k2*c[0]+k3*d[0],k0*a[1]+k1*b[1]+k2*c[1]+k3*d[1]))
            self.cur.append(d);return
        if word==b'h':
            if self.cur is not None:self.subpaths[-1][1]=True;self.start=self.cur[0];self.cur=None
            return
        if word==b're':
            if len(args)>=4:
                x,y,w,h=args[-4:];ring=[self.point(gs.ctm,p) for p in ((x,y),(x+w,y),(x+w,y+h),(x,y+h))]
                self.subpaths.append([ring,True]);self.cur=None;self.start=ring[0]
            return
        if word in PAINT:self.paint(*PAINT[word]);return
        if word==b'n':self.paint(False,False);return
        if word in (b'W',b'W*'):self.pending=word==b'W*';return
        if word==b'q':
            if len(self.stack)>=256:raise DwgError('PDF_GRAPHICS_STACK_LIMIT')
            self.stack.append(gs.copy());return
        if word==b'Q':
            if self.stack:self.gs=self.stack.pop()
            else:self.issue('PDF_GRAPHICS_STACK_UNDERFLOW')
            return
        if word==b'cm':
            matrix=matrix6(args[-6:]) if len(args)>=6 else None
            if matrix:gs.ctm=affine(matrix,gs.ctm)
            return
        if word in (b'g',b'G',b'rg',b'RG',b'k',b'K'):
            if self.uncolored:return
            space={b'g':('gray',),b'rg':('rgb',),b'k':('cmyk',)}[word.lower()];values=[v for v in args if isinstance(v,float)][-components(space):]
            if len(values)!=components(space):self.issue('PDF_COLOR_OPERANDS_INVALID');return
            if word.isupper() or word==b'RG':gs.scs=space;gs.stroke=pack(to_rgb(space,values))
            else:gs.fcs=space;gs.fill=pack(to_rgb(space,values))
            return
        if word in (b'cs',b'CS'):
            if self.uncolored or not args:return
            space=self.colorspace(args[-1],resources)
            if word==b'CS':gs.scs=space;gs.stroke=pack(to_rgb(space,initial(space))) if space[0]!='pattern' else None
            else:gs.fcs=space;gs.fill=pack(to_rgb(space,initial(space))) if space[0]!='pattern' else None
            return
        if word in (b'sc',b'scn',b'SC',b'SCN'):
            if self.uncolored:return
            space=gs.scs if word.isupper() else gs.fcs;values=[v for v in args if isinstance(v,float)]
            if space[0]=='pattern':color=self.pattern(args[-1] if args and isinstance(args[-1],str) else None,resources,space,values)
            else:color=pack(to_rgb(space,values[-components(space):] if components(space) else values))
            if word.isupper():gs.stroke=color
            else:gs.fill=color
            return
        if word==b'w':
            if args and isinstance(args[-1],float):gs.width=max(0.,args[-1])
            return
        if word==b'J':
            if args and isinstance(args[-1],float):gs.cap=CAPS.get(int(args[-1]),'butt')
            return
        if word==b'j':
            if args and isinstance(args[-1],float):gs.join=JOINS.get(int(args[-1]),'miter')
            return
        if word==b'd':
            if len(args)>=2 and isinstance(args[-2],list):self.dash(args[-2],args[-1])
            return
        if word==b'gs':
            if args:self.extgstate(args[-1],resources)
            return
        if word in TEXT_OPERATORS:self.text_operator(word,args,resources,depth);return
        if word==b'Do':
            if args and isinstance(args[-1],str):self.xobject(args[-1],resources,depth)
            return
        if word==b'BDC':
            entry=None
            if len(args)>=2 and args[-2]=='/OC':entry=self.optional(args[-1],resources)
            if len(args)>=2 and args[-2]=='/CadEntity' and isinstance(args[-1],dict) and self.embedded:
                key=text_string(args[-1].get('/Id',b''))
                # Paint of an entity restored from the embedded scene is not parsed again.
                if key in self.embedded:self.present[key]=True;entry=(EMBEDDED_LAYER,False)
            self.push(entry);return
        if word==b'BMC':self.push(None);return
        if word==b'EMC':self.pop();return
        if word==b'sh':
            if args and isinstance(args[-1],str):self.shading(args[-1],resources)
            return
        if word in (b'd0',b'd1'):self.uncolored=self.uncolored or word==b'd1';return
        if word in (b'M',b'ri',b'i',b'MP',b'DP',b'BX',b'EX'):return
        self.issue('PDF_OPERATOR_UNSUPPORTED: '+word.decode('latin1')[:16])
    # ---------------------------------------------------------------- state helpers
    def dash(self,array,phase):
        values=[float(v) for v in array if isinstance(v,(int,float)) and not isinstance(v,bool)]
        self.gs.dash=tuple(values) if values and sum(values)>0 and all(v>=0 for v in values) else ();self.gs.phase=float(phase) if isinstance(phase,(int,float)) else 0.
    def extgstate(self,label,resources):
        states=self.doc.resolve(resources.get('/ExtGState'));state=self.doc.resolve(states.get(label)) if isinstance(states,dict) else None
        if not isinstance(state,dict):self.issue('PDF_EXTGSTATE_MISSING');return
        gs=self.gs;resolve=self.doc.resolve
        for key,value in state.items():
            value=resolve(value)
            if key=='/LW' and isinstance(value,(int,float)):gs.width=max(0.,float(value))
            elif key=='/LC' and isinstance(value,(int,float)):gs.cap=CAPS.get(int(value),'butt')
            elif key=='/LJ' and isinstance(value,(int,float)):gs.join=JOINS.get(int(value),'miter')
            elif key=='/D' and isinstance(value,list) and len(value)==2 and isinstance(resolve(value[0]),list):self.dash(resolve(value[0]),resolve(value[1]))
            elif key=='/CA' and isinstance(value,(int,float)):gs.sa=max(0.,min(1.,float(value)))
            elif key=='/ca' and isinstance(value,(int,float)):gs.fa=max(0.,min(1.,float(value)))
            elif key=='/Font' and isinstance(value,list) and len(value)==2:gs.font=self.font_object(value[0]);gs.size=float(resolve(value[1]) or 0)
            elif key=='/SMask' and value not in (None,'/None'):self.issue('PDF_SOFT_MASK_IGNORED')
            elif key=='/BM' and value not in ('/Normal','/Compatible') and not (isinstance(value,list) and value and value[0] in ('/Normal','/Compatible')):self.issue('PDF_BLEND_MODE_IGNORED')
    def colorspace(self,value,resources,depth=0):
        resolve=self.doc.resolve;value=resolve(value)
        if depth>8:return ('gray',)
        if isinstance(value,str):
            simple={'/DeviceGray':('gray',),'/G':('gray',),'/CalGray':('gray',),'/DeviceRGB':('rgb',),'/RGB':('rgb',),'/CalRGB':('rgb',),'/DeviceCMYK':('cmyk',),'/CMYK':('cmyk',),'/Pattern':('pattern',None)}
            if value in simple:return simple[value]
            spaces=resolve(resources.get('/ColorSpace'));found=spaces.get(value) if isinstance(spaces,dict) else None
            if found is None:self.issue('PDF_COLORSPACE_MISSING');return ('gray',)
            return self.colorspace(found,resources,depth+1)
        if isinstance(value,list) and value:
            family=resolve(value[0])
            if family in ('/CalGray','/CalRGB','/DeviceGray','/DeviceRGB','/DeviceCMYK') or (family in ('/Pattern',) and len(value)==1):return self.colorspace(family,resources,depth+1)
            if family=='/Lab':
                params=resolve(value[1]) if len(value)>1 else {};params=params if isinstance(params,dict) else {}
                white=resolve(params.get('/WhitePoint')) or [.9505,1.,1.089];ranges=resolve(params.get('/Range')) or [-100,100,-100,100]
                return ('lab',[float(v) for v in white],[(float(ranges[0]),float(ranges[1])),(float(ranges[2]),float(ranges[3]))])
            if family=='/ICCBased':
                stream=resolve(value[1]) if len(value)>1 else {};stream=stream if isinstance(stream,dict) else {}
                if '/Alternate' in stream:return self.colorspace(stream['/Alternate'],resources,depth+1)
                return {1:('gray',),3:('rgb',),4:('cmyk',)}.get(int(resolve(stream.get('/N',3)) or 3),('rgb',))
            if family in ('/Indexed','/I') and len(value)>=4:
                base=self.colorspace(value[1],resources,depth+1);lookup=resolve(value[3])
                lookup=self.doc.decode(lookup) if isinstance(lookup,dict) else lookup if isinstance(lookup,bytes) else b''
                return ('indexed',base,int(resolve(value[2]) or 0),lookup)
            if family in ('/Separation','/DeviceN') and len(value)>=4:
                names=resolve(value[1]);names=names if isinstance(names,list) else [names]
                special='none' if names==['/None'] else 'all' if names==['/All'] else None
                return ('sep',len(names),self.colorspace(value[2],resources,depth+1),self.function(value[3]),special)
            if family=='/Pattern':return ('pattern',self.colorspace(value[1],resources,depth+1) if len(value)>1 else None)
        self.issue('PDF_COLORSPACE_UNSUPPORTED');return ('gray',)
    def function(self,value,depth=0):
        resolve=self.doc.resolve;value=resolve(value)
        if isinstance(value,list):
            parts=[self.function(v,depth+1) for v in value]
            return None if not all(parts) else lambda x:[y for f in parts for y in f(x)]
        if not isinstance(value,dict) or depth>6:return None
        kind=resolve(value.get('/FunctionType'));domain=[float(v) for v in (resolve(value.get('/Domain')) or [0,1])];ranges=resolve(value.get('/Range'))
        def clip(out):return [max(float(ranges[2*i]),min(float(ranges[2*i+1]),v)) for i,v in enumerate(out)] if isinstance(ranges,list) and len(ranges)>=2*len(out) else out
        def bounded(x):return [max(domain[2*i],min(domain[2*i+1],v)) for i,v in enumerate(x)] if len(domain)>=2*len(x) else x
        try:
            if kind==2:
                c0=[float(v) for v in resolve(value.get('/C0')) or [0.]];c1=[float(v) for v in resolve(value.get('/C1')) or [1.]];n=float(resolve(value.get('/N',1)))
                return lambda x:clip([a+(max(0.,bounded(x)[0]) if x else 0.)**n*(b-a) for a,b in zip(c0,c1)])
            if kind==3:
                functions=[self.function(v,depth+1) for v in resolve(value.get('/Functions')) or []];edges=[float(v) for v in resolve(value.get('/Bounds')) or []]
                encode=[float(v) for v in resolve(value.get('/Encode')) or []]
                if not functions or not all(functions) or len(edges)!=len(functions)-1:return None
                def stitched(x):
                    t=bounded(x)[0] if x else 0.;stops=[domain[0],*edges,domain[1]];k=sum(t>=e for e in edges);k=min(k,len(functions)-1)
                    a,b=stops[k],stops[k+1];e0,e1=(encode[2*k],encode[2*k+1]) if len(encode)>2*k+1 else (0.,1.)
                    return clip(functions[k]([e0+(t-a)*(e1-e0)/(b-a) if b!=a else e0]))
                return stitched
            if kind==0 and '_stream' in value:
                sizes=[int(v) for v in resolve(value.get('/Size'))];bits=int(resolve(value.get('/BitsPerSample',8)));data=self.doc.decode(value)
                outputs=len(ranges)//2 if isinstance(ranges,list) else 1;encode=[float(v) for v in resolve(value.get('/Encode')) or [x for s in sizes for x in (0,s-1)]]
                decode=[float(v) for v in resolve(value.get('/Decode')) or ranges or [0,1]*outputs]
                def sample(index):
                    out=[]
                    for j in range(outputs):
                        bit=(index*outputs+j)*bits;raw=int.from_bytes(data[bit//8:bit//8+(bits+7)//8+1],'big') if bit//8<len(data) else 0
                        width=((bits+7)//8+1)*8;raw=(raw>>(width-bits-bit%8))&((1<<bits)-1)
                        out.append(decode[2*j]+raw*(decode[2*j+1]-decode[2*j])/((1<<bits)-1))
                    return out
                def sampled(x):
                    x=bounded(x);positions=[]
                    for i,s in enumerate(sizes):
                        e=encode[2*i]+(x[i]-domain[2*i])*(encode[2*i+1]-encode[2*i])/((domain[2*i+1]-domain[2*i]) or 1) if i<len(x) else 0.
                        positions.append(max(0.,min(s-1,e)))
                    if len(sizes)==1:
                        low=int(positions[0]);high=min(sizes[0]-1,low+1);t=positions[0]-low;a,b=sample(low),sample(high)
                        return clip([u+t*(v-u) for u,v in zip(a,b)])
                    index=0;stride=1
                    for p,s in zip(positions,sizes):index+=int(round(p))*stride;stride*=s
                    return clip(sample(index))
                return sampled
            if kind==4 and '_stream' in value:
                program=postscript(self.doc.decode(value));return lambda x:clip(program(bounded(x)))
        except (DwgError,ValueError,TypeError,IndexError,ZeroDivisionError,OverflowError):pass
        self.issue('PDF_FUNCTION_UNSUPPORTED');return None
    def pattern(self,label,resources,space,values):
        patterns=self.doc.resolve(resources.get('/Pattern'));obj=self.doc.resolve(patterns.get(label)) if isinstance(patterns,dict) and label else None
        if not isinstance(obj,dict):self.issue('PDF_PATTERN_MISSING');return None
        if obj.get('/PatternType')==2:return self.shading_color(self.doc.resolve(obj.get('/Shading')),resources,'PDF_SHADING_PATTERN_APPROXIMATED')
        if obj.get('/PaintType')==2 and space[1]:return pack(to_rgb(space[1],values[-components(space[1]):]))
        self.issue('PDF_TILING_PATTERN_OMITTED');return None
    def shading_color(self,shading,resources,code):
        resolve=self.doc.resolve
        if not isinstance(shading,dict):self.issue('PDF_SHADING_MISSING');return None
        try:
            self.issue(code);space=self.colorspace(shading.get('/ColorSpace','/DeviceGray'),resources);function=self.function(shading.get('/Function')) if '/Function' in shading else None
            domain=[float(v) for v in resolve(shading.get('/Domain')) or ([0,1,0,1] if shading.get('/ShadingType')==1 else [0,1])]
            if function:values=function([(domain[i]+domain[i+1])/2 for i in range(0,len(domain),2)])
            else:values=[float(v) for v in resolve(shading.get('/Background')) or []] or initial(space)
            return pack(to_rgb(space,values))
        except (DwgError,ValueError,TypeError,IndexError):self.issue('PDF_SHADING_UNSUPPORTED');return None
    def shading(self,label,resources):
        shadings=self.doc.resolve(resources.get('/Shading'));shading=self.doc.resolve(shadings.get(label)) if isinstance(shadings,dict) else None
        region=self.gs.region
        if region is None:self.issue('PDF_SHADING_OMITTED');return
        color=self.shading_color(shading,resources,'PDF_SHADING_APPROXIMATED')
        if color is None:return
        saved=self.gs.fill;self.gs.fill=color
        try:self.fill_path([[ring,True] for ring in region[0]],region[1])
        finally:self.gs.fill=saved
    def optional(self,value,resources):
        resolve=self.doc.resolve;reference=value if isinstance(value,tuple) else None
        if isinstance(value,str):
            properties=resolve(resources.get('/Properties'));value=properties.get(value) if isinstance(properties,dict) else None
            reference=value if isinstance(value,tuple) else None
        node=resolve(value)
        if not isinstance(node,dict):return None
        def ocg(ref,item):
            label=text_string(resolve(item.get('/Name')) if isinstance(item,dict) and '/Name' in item else 'OCG')
            return label,isinstance(ref,tuple) and ref[1] in self.off
        if node.get('/Type')=='/OCMD':
            members=resolve(node.get('/OCGs'));members=members if isinstance(members,list) else [members] if members is not None else []
            states=[ocg(m,resolve(m)) for m in members]
            if not states:return None
            shown=[not hidden for _,hidden in states];policy=node.get('/P','/AnyOn')
            visible={'/AllOn':all(shown),'/AnyOff':not all(shown),'/AllOff':not any(shown)}.get(policy,any(shown))
            if '/VE' in node:self.issue('PDF_OC_VISIBILITY_EXPRESSION_APPROXIMATED')
            return states[0][0],not visible
        return ocg(reference,node)
    def push(self,entry):
        self.marked.append((self.layer,self.hidden))
        if entry:
            label,hidden=entry;layer=self.layers.setdefault(label,{'id':label,'name':label})
            if hidden:layer['flags']={'off':True}
            self.layer=label;self.hidden=self.hidden or hidden
    def pop(self):
        if self.marked:self.layer,self.hidden=self.marked.pop()
    # ---------------------------------------------------------------- painting
    def paint(self,stroke,fill,close=False,evenodd=False):
        subpaths=self.subpaths;self.subpaths=[];self.cur=None;pending=self.pending;self.pending=None;gs=self.gs
        if subpaths and (stroke or fill):
            if close:subpaths[-1][1]=True
            if not self.painted and fill and not stroke and self.layer=='PDF' and len(subpaths)==1 and gs.fa>=1 and gs.fill is not None and not self.marked:
                if {(round(x,3),round(y,3)) for x,y in subpaths[0][0]} in self.paper:
                    self.painted+=1;self.issue('PDF_PAPER_BACKDROP_HIDDEN');self.backdrop=gs.fill;subpaths=[];fill=False
            if subpaths:
                self.painted+=1
                if gs.clip:
                    if fill and gs.fill is not None and gs.fa>0:self.fill_path(subpaths,evenodd)
                    if stroke and gs.stroke is not None and gs.sa>0:self.stroke_path(subpaths)
        if pending is not None:self.clip_with(subpaths,pending)
    def clip_with(self,subpaths,evenodd):
        gs=self.gs;rings=[dedupe(points) for points,_ in subpaths];rings=[r for r in rings if len(r)>=3]
        if not rings or not gs.clip:gs.clip=[];gs.region=None;return
        polygon=None
        if len(rings)==1:
            sign=convex(rings[0])
            if sign:polygon=rings[0] if sign>0 else rings[0][::-1]
        if polygon is None:polygon=hull([p for ring in rings for p in ring]);self.issue('PDF_CLIP_APPROXIMATED_CONVEX')
        gs.clip=clip_polygon(polygon,gs.clip) if len(polygon)>=3 else [];gs.region=(rings,evenodd)
    def fill_path(self,subpaths,evenodd):
        gs=self.gs;rings=[points for points,_ in subpaths if len(points)>=3]
        if not rings or not gs.clip:return
        area=bounds(rings)
        if not contains(gs.clip,area):rings=[r for r in (clip_polygon(r,gs.clip) for r in rings) if len(r)>=3]
        if not rings:return
        try:triangles=fill_triangles(rings,'evenodd' if evenodd else 'nonzero')
        except DwgError:self.issue('PDF_COMPLEX_FILL_OMITTED');return
        if triangles:self.add('MESH',(self.layer,not self.hidden,(('rgb',gs.fill),*((('opacity',round(gs.fa,4)),) if gs.fa<1 else ()))),triangles)
    def stroke_path(self,subpaths):
        gs=self.gs;a,b,c,d=gs.ctm[:4];scale=math.sqrt(abs(a*d-b*c));width=gs.width*scale;pieces=[]
        dash=[v*scale for v in gs.dash] if gs.dash else None
        for points,closed in subpaths:
            if len(points)<2:continue
            if closed and points[0]!=points[-1]:points=points+[points[0]]
            if len(points)>=4:points=simplify(points)
            pieces.extend(dashed(points,dash,gs.phase*scale) if dash else [points])
        if not pieces:return
        paper=width*self.page_scale;dots=gs.cap!='butt' and paper>HAIRLINE;clip=gs.clip;inside=contains(clip,bounds(pieces));segments=[]
        for piece in pieces:
            for s,t in zip(piece,piece[1:]):
                if s==t and not dots:continue
                if not inside:
                    clipped=clip_segment(s,t,clip)
                    if clipped is None:continue
                    s,t=clipped
                segments.append(s);segments.append(t)
        if not segments:return
        style=[('rgb',gs.stroke),('linecap',gs.cap),('linejoin',gs.join),('lineweightMm',round(paper*25.4/72,6))]
        if paper>HAIRLINE:style.append(('strokeWidth',float(f'{width:.6g}')))
        if gs.sa<1:style.append(('opacity',round(gs.sa,4)))
        self.add('LINE_SEGMENTS',(self.layer,not self.hidden,tuple(style)),segments)
    def add(self,kind,key,points):
        batch=self.batch
        if batch is None or batch[0]!=kind or batch[1]!=key:self.flush();batch=self.batch=[kind,key,[]]
        batch[2].extend(points)
        if len(batch[2])>=30000:self.flush()
    def flush(self):
        batch=self.batch;self.batch=None
        if not batch or not batch[2]:return
        kind,(layer,visible,style),points=batch
        if kind=='LINE_SEGMENTS':geometry={'kind':kind,'vertices':[[x,y,0.] for x,y in points]};self.vertices+=len(points)
        else:
            lookup={};unique=[];indices=[]
            for p in points:
                i=lookup.get(p)
                if i is None:i=lookup[p]=len(unique);unique.append([p[0],p[1],0.])
                indices.append(i)
            geometry={'kind':'MESH','vertices':unique,'indices':indices};self.vertices+=len(unique)
        if self.vertices>8000000:raise DwgError('PDF_GEOMETRY_BUDGET_EXCEEDED')
        self.entity(layer,visible,dict(style),geometry,'PDF_VECTOR',{'displayOnly':True,'packetGeometry':'display-only'})
    def entity(self,layer,visible,style,geometry,native,extra=None,matrix=IDENTITY):
        if layer==EMBEDDED_LAYER:return
        n=len(self.entities)
        self.entities.append({'id':'pdf'+str(n),'handle':str(n),'layerId':layer,'matrix':list(matrix),'geometry':geometry,'style':style,'nativeType':native,
            'decodeStatus':'decoded','visible':visible,**(extra or {})})
        if n>=200000:raise DwgError('PDF_ENTITY_LIMIT')
    # ---------------------------------------------------------------- resources
    def xobject(self,label,resources,depth):
        objects=self.doc.resolve(resources.get('/XObject'));reference=objects.get(label) if isinstance(objects,dict) else None;obj=self.doc.resolve(reference)
        if not isinstance(obj,dict):self.issue('PDF_XOBJECT_MISSING');return
        subtype=obj.get('/Subtype')
        if subtype=='/Image':self.issue('PDF_IMAGE_OMITTED');return
        if subtype!='/Form' or '_stream' not in obj:self.issue('PDF_XOBJECT_UNSUPPORTED');return
        key=reference[1] if isinstance(reference,tuple) else id(obj)
        if key in self.forms:self.issue('PDF_FORM_RECURSION');return
        self.forms.add(key);saved=(self.gs,self.subpaths,self.cur,self.start,self.pending);gs=self.gs=self.gs.copy();self.subpaths=[];self.cur=None;self.pending=None
        try:
            matrix=matrix6(self.doc.resolve(obj.get('/Matrix')))
            if matrix:gs.ctm=affine(matrix,gs.ctm)
            area=box(self.doc.resolve(obj.get('/BBox')))
            if area:
                ring=[self.point(gs.ctm,p) for p in ((area[0],area[1]),(area[2],area[1]),(area[2],area[3]),(area[0],area[3]))]
                if signed_area(ring)<0:ring.reverse()
                gs.clip=clip_polygon(ring,gs.clip) if abs(signed_area(ring))>0 else []
            entry=self.optional(obj['/OC'],resources) if '/OC' in obj else None;self.push(entry)
            try:self.execute(self.doc.decode(obj),self.doc.resolve(obj.get('/Resources')) or resources,depth+1)
            finally:self.pop()
        finally:self.gs,self.subpaths,self.cur,self.start,self.pending=saved;self.forms.discard(key)
    def inline_image(self,data,position):
        parser=Parser(data,position);params={}
        while True:
            t=parser.token()
            if t is None:return len(data)
            if t==('k',b'ID'):break
            if t[0]=='v' and isinstance(t[1],str):
                try:params[t[1]]=parser.value()
                except DwgError:return len(data)
        start=parser.position+(1 if data[parser.position:parser.position+1] in (b' ',b'\n',b'\r',b'\t',b'\f',b'\0') else 0);self.issue('PDF_INLINE_IMAGE_OMITTED')
        get=lambda *keys:next((params[k] for k in keys if k in params),None)
        length=get('/L','/Length');end=None
        if isinstance(length,(int,float)) and length>=0:end=start+int(length)
        elif not get('/F','/Filter'):
            width,height,bits=get('/W','/Width'),get('/H','/Height'),get('/BPC','/BitsPerComponent')
            space=get('/CS','/ColorSpace');count=1 if get('/IM','/ImageMask') else {'/G':1,'/DeviceGray':1,'/RGB':3,'/DeviceRGB':3,'/CMYK':4,'/DeviceCMYK':4,'/I':1,'/Indexed':1}.get(space if isinstance(space,str) else '/I' if isinstance(space,list) else '',None)
            bits=1 if get('/IM','/ImageMask') else bits
            if all(isinstance(v,(int,float)) for v in (width,height,bits)) and count:end=start+int(height)*((int(width)*int(bits)*count+7)//8)
        if end is not None:
            m=re.compile(rb'\s*EI(?=[\s]|\Z)').match(data,end)
            if m:return m.end()
        for m in re.finditer(rb'\sEI(?=[\s]|\Z)',data[start:]):
            following=data[start+m.end():start+m.end()+48]
            if not re.search(rb'[^\x09\x0a\x0d\x20-\x7e]',following):return start+m.end()
        return len(data)
    # ---------------------------------------------------------------- text
    def font_object(self,reference):
        key=reference[1] if isinstance(reference,tuple) else id(reference)
        if key not in self.fonts:
            obj=self.doc.resolve(reference)
            self.fonts[key]=Font(self,obj) if isinstance(obj,dict) else None
            if self.fonts[key] is None:self.issue('PDF_FONT_MISSING')
            elif self.fonts[key].guessed:self.issue('PDF_TEXT_ENCODING_GUESSED')
        return self.fonts[key]
    def text_operator(self,word,args,resources,depth):
        gs=self.gs
        if word==b'BT':self.tm=self.tlm=(1.,0.,0.,1.,0.,0.);return
        if word==b'ET':self.tm=self.tlm=None;return
        if word==b'Tf':
            if len(args)>=2 and isinstance(args[-2],str):
                fonts=self.doc.resolve(resources.get('/Font'));reference=fonts.get(args[-2]) if isinstance(fonts,dict) else None
                gs.font=self.font_object(reference) if reference is not None else None;gs.size=float(args[-1]) if isinstance(args[-1],float) else 0.
                if reference is None:self.issue('PDF_FONT_MISSING')
            return
        numbers=[v for v in args if isinstance(v,float)]
        if word in (b'Tc',b'Tw',b'Tz',b'TL',b'Ts',b'Tr'):
            if numbers:
                v=numbers[-1]
                if word==b'Tc':gs.tc=v
                elif word==b'Tw':gs.tw=v
                elif word==b'Tz':gs.th=v/100
                elif word==b'TL':gs.tl=v
                elif word==b'Ts':gs.rise=v
                else:gs.tr=int(v)
            return
        if self.tm is None:self.tm=self.tlm=(1.,0.,0.,1.,0.,0.)
        if word in (b'Td',b'TD'):
            if len(numbers)>=2:
                tx,ty=numbers[-2:]
                if word==b'TD':gs.tl=-ty
                self.tm=self.tlm=affine((1.,0.,0.,1.,tx,ty),self.tlm)
            return
        if word==b'Tm':
            matrix=matrix6(args[-6:]) if len(args)>=6 else None
            if matrix:self.tm=self.tlm=matrix
            return
        if word in (b'T*',b"'",b'"'):
            if word==b'"' and len(args)>=3:gs.tw,gs.tc=(float(v) if isinstance(v,float) else 0. for v in args[-3:-1])
            self.tm=self.tlm=affine((1.,0.,0.,1.,0.,-gs.tl),self.tlm)
            if word==b'T*':return
        if word==b'TJ':items=args[-1] if args and isinstance(args[-1],list) else []
        else:items=[args[-1]] if args and isinstance(args[-1],bytes) else []
        self.show(items,word.decode('latin1'),resources,depth)
    def show(self,items,op,resources,depth):
        gs=self.gs;font=gs.font
        if font is None:self.issue('PDF_TEXT_FONT_MISSING');return
        if font.vertical:self.issue('PDF_VERTICAL_TEXT_APPROXIMATED')
        size,th,tc,tw=gs.size,gs.th,gs.tc,gs.tw;visible=gs.tr not in (3,7) and size!=0 and gs.clip;color=gs.stroke if gs.tr in (1,5) else gs.fill
        alpha=gs.sa if gs.tr in (1,5) else gs.fa
        if visible and not font.type3:self.issue('PDF_TEXT_FONT_SUBSTITUTED: '+op,0)
        for item in items:
            if isinstance(item,float):
                tx=-item/1000*size*th;m=self.tm;self.tm=(m[0],m[1],m[2],m[3],m[4]+tx*m[0],m[5]+tx*m[1]);continue
            if not isinstance(item,bytes):continue
            for code,count in font.split(item):
                char=font.text(code);w0=font.width(code,char)
                if visible:
                    if font.type3:self.type3_glyph(font,code,size,th,depth)
                    elif color is not None and alpha>0:self.glyph(font,char,w0*size*th,size,color,alpha)
                tx=(w0*size+tc+(tw if code==32 and count==1 else 0.))*th;m=self.tm;self.tm=(m[0],m[1],m[2],m[3],m[4]+tx*m[0],m[5]+tx*m[1])
    def glyph(self,font,char,advance,size,color,alpha):
        if char is None:self.issue('PDF_TEXT_UNICODE_UNAVAILABLE');self.flush_run();return
        A=affine(self.tm,self.gs.ctm);style=(font.family,abs(size),color,alpha,self.layer,not self.hidden,self.gs.rise);run=self.run
        if run is not None and run['style']==style:
            B=run['A'];scale=max(abs(v) for v in B[:4]) or 1.
            if all(abs(A[i]-B[i])<=1e-6*scale for i in range(4)):
                det=B[0]*B[3]-B[1]*B[2]
                if det:
                    dx,dy=A[4]-B[4],A[5]-B[5];u=(dx*B[3]-dy*B[2])/det;v=(dy*B[0]-dx*B[1])/det;gap=u-run['end'];em=abs(size)
                    if abs(v)<=.02*em and -.35*em<=gap<=1.2*em:
                        if gap>.18*em and run['chars'][-1][2]!=' ' and char!=' ':run['chars'].append((run['end'],u,' '))
                        run['chars'].append((u,u+advance,char));run['end']=u+advance;return
        self.flush_run()
        self.run={'A':A,'style':style,'chars':[(0.,advance,char)],'end':advance}
    def flush_run(self):
        run=self.run;self.run=None
        if not run:return
        chars=run['chars']
        while chars and not chars[0][2].strip():chars=chars[1:]
        while chars and not chars[-1][2].strip():chars=chars[:-1]
        if not chars:return
        family,size,color,alpha,layer,visible,rise=run['style'];A=run['A'];start,end=chars[0][0],chars[-1][1]
        if abs(A[0]*A[3]-A[1]*A[2])<1e-18:self.issue('PDF_TEXT_MATRIX_SINGULAR');return
        geometry={'kind':'TEXT','text':escape_text(''.join(c[2] for c in chars)),'insertion':[start,rise,0.],'height':size*cap_ratio(family),'widthFactor':1.,
            'normal':[0.,0.,1.],'rotation':0.,'horizontalAlign':0,'verticalAlign':0}
        if end-start>1e-9*size:geometry.update(horizontalAlign=5,alignmentPoint=[end,rise,0.])
        matrix=(A[0],A[2],0.,A[4],A[1],A[3],0.,A[5],0.,0.,1.,0.,0.,0.,0.,1.)
        self.entity(layer,visible,{'rgb':color,**({'opacity':round(alpha,4)} if alpha<1 else {})},geometry,'PDF_TEXT',{'textStyle':{'fontName':family,'widthFactor':1.}},matrix)
    def type3_glyph(self,font,code,size,th,depth):
        label=font.names.get(code);procs=font.procs if isinstance(font.procs,dict) else {}
        proc=self.doc.resolve(procs.get(label)) if label else None
        if not isinstance(proc,dict) or '_stream' not in proc:self.issue('PDF_TYPE3_GLYPH_MISSING');return
        if depth>8:self.issue('PDF_TYPE3_NESTING_LIMIT');return
        self.issue('PDF_TYPE3_TEXT_AS_GEOMETRY');self.flush_run()
        saved=(self.gs,self.subpaths,self.cur,self.start,self.pending,self.tm,self.tlm,self.uncolored);gs=self.gs=self.gs.copy()
        gs.ctm=affine(affine(font.matrix,(size*th,0.,0.,size,0.,gs.rise)),affine(self.tm,gs.ctm));self.subpaths=[];self.cur=None;self.pending=None;self.uncolored=False
        try:self.execute(self.doc.decode(proc),font.resources if isinstance(font.resources,dict) else self.page_resources,depth+1)
        finally:self.gs,self.subpaths,self.cur,self.start,self.pending,self.tm,self.tlm,self.uncolored=saved
    # ---------------------------------------------------------------- page
    def read(self):
        resolve=self.doc.resolve;self.page_resources=resolve(self.page.get('/Resources')) or {}
        contents=resolve(self.page.get('/Contents'));contents=contents if isinstance(contents,list) else [contents] if contents is not None else []
        parts=[]
        for item in contents:
            stream=resolve(item)
            if isinstance(stream,dict) and '_stream' in stream:
                try:parts.append(self.doc.decode(stream))
                except DwgError as error:
                    if 'LIMIT' in str(error):raise
                    self.issue(str(error))
        # Content streams split only at token boundaries; join as one program.
        self.execute(b'\n'.join(parts),self.page_resources);self.flush_run();self.flush()


PAINT={b'S':(True,False),b's':(True,False,True),b'f':(False,True),b'F':(False,True),b'f*':(False,True,False,True),b'B':(True,True),b'B*':(True,True,False,True),b'b':(True,True,True),b'b*':(True,True,True,True)}
TEXT_OPERATORS={b'BT',b'ET',b'Tf',b'Tc',b'Tw',b'Tz',b'TL',b'Ts',b'Tr',b'Td',b'TD',b'Tm',b'T*',b'Tj',b'TJ',b"'",b'"'}


def embedded_scene(document):
    """Embedded CAD scene of a CAD Native PDF export, or None."""
    from .embedded_scene import unpack
    node=document.resolve(document.catalog.get('/CadNativeScene'))
    if not isinstance(node,dict) or '_stream' not in node:return None
    try:return unpack(document.decode(node,256*1024*1024))
    except DwgError as error:
        if 'LIMIT' in str(error):raise
        return None


def read(path):
    document=Document(path);scene=embedded_scene(document)
    if scene is not None:
        frame=(scene.get('display') or {}).get('plotFrame')
        frame=frame if isinstance(frame,list) and len(frame)==3 and all(isinstance(v,(int,float)) and not isinstance(v,bool) for v in frame) and frame[0]>0 else None
        reader=Reader(document,scene['emitted'],frame);reader.read()
        from .embedded_scene import merge
        return merge(scene,reader.present,parse_result(path,document,reader),'PDF')
    reader=Reader(document);reader.read()
    return parse_result(path,document,reader)


def parse_result(path,document,reader):
    issues=[{'code':code,**({'count':count} if count>1 else {})} for code,count in sorted(reader.counts.items())]
    issues+=[{'code':code} for code in sorted(document.issues)]
    if getattr(reader,'backdrop',None) is not None:
        for item in issues:
            if item['code']=='PDF_PAPER_BACKDROP_HIDDEN':item['rgb']=reader.backdrop
    return {'schemaVersion':'cad-scene-0.2','source':{'format':'PDF','name':Path(path).name,'page':reader.info},
        'units':{'unit':'pt','status':'PDF-page-space','details':'Page 1 after CropBox origin, /Rotate and UserUnit; 1 unit = 1/72 in on paper.'},
        'layers':list(reader.layers.values()),'entities':reader.entities,'issues':issues+[
            {'code':'PDF_VECTOR_SUBSET','details':'Page 1 paths, fills and positioned text. Text uses substituted system fonts; raster images, shadings, soft masks, blend modes and non-convex clips are approximated or omitted as listed.'}],'complete':False}
