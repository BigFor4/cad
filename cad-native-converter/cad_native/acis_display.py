"""Original bounded SAB topology reader: native straight/elliptic edge display.
No BRep booleans or replacement geometry is claimed.
"""
import hashlib,math,struct
from collections import Counter
from .binary import DwgError

class SAB:
    def __init__(self,data):
        self.data=data;self.cursor=15
        if not data.startswith(b'ACIS BinaryFile'):raise DwgError('ACIS_SAB_HEADER')
        self.version,self.count,self.bodies,self.flags=self.unpack('<4i')
        self.records=[];row=[];self.header=[]
        for _ in range(3000000):
            tag,value=self.token()
            if tag==17:
                self.records.append(row);row=[]
                if len(self.records)>200000:raise DwgError('ACIS_RECORD_LIMIT')
            else:row.append((tag,value))
            if len(row)>=4 and row[-4:]==[(14,'End'),(14,'of'),(14,'ACIS'),(13,'data')]:break
        else:raise DwgError('ACIS_TOKEN_LIMIT')
        # Product/version/date and tolerance tokens precede the first identifier.
        if not self.records:raise DwgError('ACIS_NO_RECORDS')
        first=self.records[0];start=next((i for i,(tag,_) in enumerate(first) if tag in (13,14)),None)
        if start is None:raise DwgError('ACIS_RECORD_HEADER')
        self.header=first[:start];self.records[0]=first[start:]
    def unpack(self,fmt):
        size=struct.calcsize(fmt)
        if self.cursor+size>len(self.data):raise DwgError('ACIS_TRUNCATED')
        value=struct.unpack_from(fmt,self.data,self.cursor);self.cursor+=size;return value
    def token(self):
        tag=self.unpack('<B')[0]
        if tag in (4,12):value=self.unpack('<i')[0]
        elif tag==6:value=self.unpack('<d')[0]
        elif tag in (7,8,9,13,14):
            size=self.unpack({8:'<H',9:'<I'}.get(tag,'<B'))[0]
            if size>1048576 or self.cursor+size>len(self.data):raise DwgError('ACIS_STRING_LIMIT')
            value=self.data[self.cursor:self.cursor+size].decode('latin1');self.cursor+=size
        elif tag in (19,20):value=list(self.unpack('<3d'))
        elif tag in (10,11,15,16,17):value=None
        else:raise DwgError('ACIS_TAG_UNSUPPORTED: '+str(tag))
        if tag in (6,19,20) and not all(math.isfinite(v) for v in (value if isinstance(value,list) else [value])):raise DwgError('ACIS_NONFINITE')
        return tag,value
    def name(self,row):return '-'.join(v for t,v in row if t in (13,14))
    def refs(self,row):return [v for t,v in row if t==12]
    def vertex(self,index):
        if not 0<=index<len(self.records):raise DwgError('ACIS_REFERENCE')
        v=self.records[index]
        if self.name(v)!='vertex':raise DwgError('ACIS_VERTEX_REFERENCE')
        refs=self.refs(v)
        if not refs or not 0<=refs[-1]<len(self.records):raise DwgError('ACIS_POINT_REFERENCE')
        p=self.records[refs[-1]]
        if self.name(p)!='point':raise DwgError('ACIS_POINT_REFERENCE')
        point=next((v for t,v in p if t==19),None)
        if point is None:raise DwgError('ACIS_POINT_FIELDS')
        return point
    def edges(self):
        paths=[];omitted=Counter();total=0
        for row in self.records:
            if self.name(row)=='body' and (not self.refs(row) or self.refs(row)[-1]!=-1):
                raise DwgError('ACIS_BODY_TRANSFORM_UNSUPPORTED')
        for row in self.records:
            if self.name(row)!='edge':continue
            total+=1;refs=self.refs(row)
            if len(refs)<6:raise DwgError('ACIS_EDGE_FIELDS')
            if not 0<=refs[-1]<len(self.records):raise DwgError('ACIS_CURVE_REFERENCE')
            a,b=self.vertex(refs[2]),self.vertex(refs[3]);curve=self.records[refs[-1]];kind=self.name(curve)
            if kind=='straight-curve':path=[a,b]
            elif kind=='ellipse-curve':
                points=[v for t,v in curve if t in (19,20)];numbers=[v for t,v in curve if t==6]
                if len(points)<3 or not numbers:raise DwgError('ACIS_ELLIPSE_FIELDS')
                center,normal,major=points[:3];ratio=numbers[0]
                radius=math.sqrt(sum(v*v for v in major));minor=[(normal[1]*major[2]-normal[2]*major[1])*ratio,(normal[2]*major[0]-normal[0]*major[2])*ratio,(normal[0]*major[1]-normal[1]*major[0])*ratio]
                params=[v for t,v in row if t==6]
                if len(params)<2:raise DwgError('ACIS_EDGE_PARAMETERS')
                start,end=params[:2];steps=min(4096,max(8,math.ceil(abs(end-start)*max(radius,1.)/.5)))
                path=[[center[k]+math.cos(start+(end-start)*i/steps)*major[k]+math.sin(start+(end-start)*i/steps)*minor[k] for k in range(3)] for i in range(steps+1)]
                if min(max(math.dist(path[0],a),math.dist(path[-1],b)),max(math.dist(path[-1],a),math.dist(path[0],b)))>1e-4:omitted['ellipse-endpoint-mismatch']+=1;continue
            else:omitted[kind]+=1;continue
            paths.append(path)
        edge_count=len(paths);surfaces=0
        if not total:
            for row in self.records:
                if self.name(row)!='sphere-surface':continue
                center=next(v for t,v in row if t==19);radius=next(v for t,v in row if t==6)
                axes=[v for t,v in row if t==20]
                if len(axes)!=2 or radius<=0:raise DwgError('ACIS_SPHERE_FIELDS')
                a,b=axes;c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
                for x,y in ((a,b),(a,c),(b,c)):
                    paths.append([[center[k]+radius*(math.cos(i*math.pi/32)*x[k]+math.sin(i*math.pi/32)*y[k]) for k in range(3)] for i in range(65)])
                surfaces+=1
        return paths,{'edges':total,'displayedEdges':edge_count,'analyticSphereSurfaces':surfaces,'unsupportedCurves':dict(omitted),'status':'native-edge-wireframe; surfaces not tessellated'}

def read_entity(frame):
    r=frame.bits
    if r.read(1):return None,{'empty':True}
    r.read(1);version=r.bs()
    if version!=2:raise DwgError('ACIS_VERSION_UNSUPPORTED: '+str(version))
    start=r.position;raw=r.raw((r.end-start)//8);sab=SAB(raw);r.position=start+sab.cursor*8
    paths,coverage=sab.edges()
    return ({'kind':'LINE_SEGMENTS','vertices':[p for path in paths for a,b in zip(path,path[1:]) for p in (a,b)],'coordinateSpace':'WCS'} if paths else None),{'sha256':hashlib.sha256(raw[:sab.cursor]).hexdigest(),**coverage}
