"""Original bounded DWF6/W2D plot reader, from published WHIP format descriptions."""
import math,re,struct,zipfile
import xml.etree.ElementTree as ET
from pathlib import Path,PurePosixPath
from .binary import DwgError
from .geometry import IDENTITY

class W2D:
    def __init__(self,data,prefix):
        if not data.startswith(b'(W2D V06.00)'):raise DwgError('W2D_VERSION_UNSUPPORTED')
        self.data=data;self.p=12;self.current=[0,0];self.visible=True;self.fill=False;self.color=7;self.layer='0';self.prefix=prefix;self.layers={};self.entities=[];self.issues=set();self.ops={};self.layer_names={};self.rgb=0;self.font_height=200.;self.font_name="Arial";self.font_rotation=0.
    def take(self,n):
        if n<0 or self.p+n>len(self.data):raise DwgError('W2D_TRUNCATED')
        b=self.data[self.p:self.p+n];self.p+=n;return b
    def unpack(self,fmt):return struct.unpack(fmt,self.take(struct.calcsize(fmt)))
    def number(self):
        while self.p<len(self.data) and self.data[self.p] in b' \t\r\n,':self.p+=1
        m=re.match(rb'[-+]?\d+(?:\.\d*)?',self.data[self.p:])
        if not m:raise DwgError('W2D_NUMBER')
        self.p+=len(m[0]);return float(m[0])
    def quoted(self):
        while self.p<len(self.data) and self.data[self.p] in b' \r\n\t':self.p+=1
        quote=self.take(1)[0]
        if quote not in (34,39):raise DwgError('W2D_STRING')
        out=bytearray()
        while self.p<len(self.data):
            c=self.take(1)[0]
            if c==quote:return out.decode('utf8',errors='replace')
            if c==92:c=self.take(1)[0]
            out.append(c)
        raise DwgError('W2D_UNTERMINATED_STRING')
    def extended(self):
        start=self.p;depth=1;quote=None
        while self.p<len(self.data):
            c=self.take(1)[0]
            if quote:
                if c==92:self.take(1)
                elif c==quote:quote=None
            elif c in (34,39):quote=c
            elif c==40:depth+=1
            elif c==41:
                depth-=1
                if not depth:return self.data[start:self.p-1].decode('utf8',errors='replace')
        raise DwgError('W2D_UNTERMINATED_OPCODE')
    def count(self):
        n=self.take(1)[0]
        if not n:n=self.unpack('<H')[0]+256
        if n>100000:raise DwgError('W2D_POINT_LIMIT')
        return n
    def point(self,short=False,relative=True):
        x,y=self.unpack('<hh' if short else '<ii')
        if relative:x+=self.current[0];y+=self.current[1]
        self.current=[x,y];return [float(x),float(y),0.]
    def emit(self,points,closed=False,mesh=False):
        if not self.visible or len(points)<2:return
        layer=self.prefix+'/'+self.layer;self.layers.setdefault(layer,{'id':layer,'name':layer})
        g={'kind':'LWPOLYLINE','vertices':points,'closed':closed,'bulges':[],'coordinateSpace':'WCS'}
        if mesh:
            g={'kind':'MESH','vertices':points,'indices':[j for i in range(len(points)-2) for j in ((i,i+1,i+2) if i%2==0 else (i+1,i,i+2))]}
        elif closed and self.fill:
            from .polygon import triangulate
            triangles=triangulate([points]);g={'kind':'MESH','vertices':[p for t in triangles for p in t],'indices':list(range(len(triangles)*3))}
        self.entities.append({'id':self.prefix+':'+str(len(self.entities)),'layerId':layer,'geometry':g,'matrix':list(IDENTITY),'style':{'rgb':self.rgb} if self.rgb is not None else {'aci':self.color},'visible':True,'displayOnly':True,'packetGeometry':'display-only','nativeType':'DWF_PLOT','decodeStatus':'partial'})
        if len(self.entities)>200000:raise DwgError('W2D_ENTITY_LIMIT')
    def read(self):
        while self.p<len(self.data):
            at=self.p;op=self.take(1)[0]
            if op in b' \r\n\t':continue
            self.ops[op]=self.ops.get(op,0)+1
            if op==40:
                text=self.extended();name=text.split(None,1)[0]
                if name=='Layer':
                    fields=text.split(None,2);self.layer=fields[2].strip("'\"") if len(fields)>2 else fields[1];self.layer_names[int(fields[1])]=self.layer
                elif name=='EndOfDWF':break
                elif name not in ('W2D','Creator','Created','Modified','SourceFilename','SourceCreated','SourceModified','Units','Title','Embed','NamedView','View','PlotInfo','PlotOptimized','LineStyle','URL','Comment'):self.issues.add('W2D_TRAIT_UNSUPPORTED: '+name)
            elif op in (86,118):self.visible=op==86
            elif op in (70,102):self.fill=op==70
            elif op==172:
                index=self.count();self.layer=self.layer_names.get(index,str(index))
            elif op==204:
                self.count();self.issues.add('W2D_LINE_PATTERN_NOT_RENDERED')
            elif op==3:
                a=self.unpack('<4B');self.rgb=(a[0]<<16)|(a[1]<<8)|a[2]
            elif op==99:
                self.color=self.take(1)[0];self.rgb=0 if self.color==0 else None
            elif op==67:
                self.color=int(self.number());self.rgb=0 if self.color==0 else None
            elif op==79:self.current=list(self.unpack('<ii'))
            elif op in (12,108):self.emit([self.point(op==12),self.point(op==12)])
            elif op in (16,112,20,116,13,109,0x8d):
                n=self.count();points=[self.point(op in (16,20,13,0x8d)) for _ in range(n)]
                self.emit(points,closed=self.fill,mesh=op in (20,116))
            elif op in (76,80):
                n=2 if op==76 else int(self.number());points=[[self.number(),self.number(),0.] for _ in range(n)];self.current=points[-1][:2];self.emit(points,closed=self.fill)
            elif op in (120,88,24):
                point=self.point(relative=op!=88);text=self.quoted()
                if self.visible:
                    layer=self.prefix+'/'+self.layer;self.layers.setdefault(layer,{'id':layer,'name':layer})
                    self.entities.append({'id':self.prefix+':'+str(len(self.entities)),'layerId':layer,'geometry':{'kind':'TEXT','insertion':point,'height':self.font_height,'rotation':self.font_rotation,'text':text},'matrix':list(IDENTITY),'textStyle':{'fontName':self.font_name},'style':{'rgb':self.rgb} if self.rgb is not None else {'aci':self.color},'visible':True,'displayOnly':True,'packetGeometry':'display-only','nativeType':'DWF_TEXT','decodeStatus':'partial'})
                if op==24:
                    if self.take(2)!=bytes([1,1]):raise DwgError('W2D_COMPLEX_TEXT_VARIANT_UNSUPPORTED')
                    for _ in range(4):self.point()
                    if self.take(1)!=bytes([1]):raise DwgError('W2D_COMPLEX_TEXT_BOUNDS_UNSUPPORTED')
                    self.issues.add('W2D_COMPLEX_TEXT_DECORATION_NOT_RENDERED')
            elif op in (146,5,101):
                center=self.point(op==5)
                if op==146:
                    major=self.unpack('<I')[0];minor=major;start,end=self.unpack('<HH');tilt=0
                else:
                    major,minor=self.unpack('<HH' if op==5 else '<II');start,end,tilt=self.unpack('<HHH')
                start*=math.tau/65536;end*=math.tau/65536;tilt*=math.tau/65536;sweep=(end-start)%math.tau or math.tau
                points=[]
                for i in range(65):
                    t=start+sweep*i/64;x=major*math.cos(t);y=minor*math.sin(t)
                    points.append([center[0]+x*math.cos(tilt)-y*math.sin(tilt),center[1]+x*math.sin(tilt)+y*math.cos(tilt),0.])
                self.emit(points,closed=self.fill)
            elif op in (18,114):
                center=self.point(op==18);radius=self.unpack('<H' if op==18 else '<I')[0]
                self.emit([[center[0]+radius*math.cos(i*math.pi/32),center[1]+radius*math.sin(i*math.pi/32),0.] for i in range(65)],closed=True)
            elif op==6:
                mask=self.unpack('<H')[0]
                if mask&~0x7ff:raise DwgError('W2D_FONT_FIELDS')
                if mask&1:self.font_name=self.quoted()
                for bit in (2,4,8,16):
                    if mask&bit:self.take(1)
                if mask&32:self.font_height=abs(self.unpack('<i')[0]) or 1.
                if mask&64:self.font_rotation=self.unpack('<H')[0]*math.tau/65536
                for bit in (128,256,512):
                    if mask&bit:self.take(2);self.issues.add('W2D_FONT_ADVANCED_METRIC_UNSUPPORTED')
                if mask&1024:self.take(4);self.issues.add('W2D_FONT_FLAGS_UNSUPPORTED')
            elif op==123:
                length,code=self.unpack('<IH')
                if not length:raise DwgError('W2D_COMPRESSED_BLOCK_UNSUPPORTED: '+str(code))
                self.take(length-2);self.issues.add('W2D_BINARY_OPCODE_UNSUPPORTED: '+str(code))
            elif op==23:self.take(4)
            else:raise DwgError(f'W2D_OPCODE_UNSUPPORTED: {op} at {at}')
            if len(self.entities)>200000:raise DwgError('W2D_ENTITY_LIMIT')
        return self

def _read(path):
    entities=[];layers=[];issues=[];sheets=[];offset=0.
    with zipfile.ZipFile(path) as z:
        if len(z.infolist())>4096 or sum(i.file_size for i in z.infolist())>256*1024*1024:raise DwgError('DWF_PACKAGE_LIMIT')
        names={n.replace('\\','/'):n for n in z.namelist()}
        if len(names)!=len(z.namelist()):raise DwgError('DWF_DUPLICATE_RESOURCE_PATH')
        descriptors=[n for n in names if n.endswith('/descriptor.xml')]
        for sheet_index,name in enumerate(descriptors):
            raw=z.read(names[name])
            if len(raw)>2*1024*1024 or b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():raise DwgError('DWF_XML_INVALID')
            root=ET.fromstring(raw);title=root.attrib.get('name',str(sheet_index+1));prefix='sheet'+str(sheet_index+1)+':'+title
            for item in root.iter():
                role=item.attrib.get('role','')
                if role=='2d vector markup':issues.append({'code':'DWF_MARKUP_NOT_RENDERED','sheet':title});continue
                if role!='2d streaming graphics':continue
                href=item.attrib['href'].replace('\\','/')
                if PurePosixPath(href).is_absolute() or '..' in PurePosixPath(href).parts:raise DwgError('DWF_RESOURCE_PATH')
                resource=names[href];info=z.getinfo(resource)
                if info.file_size>64*1024*1024:raise DwgError('DWF_RESOURCE_LIMIT')
                page=W2D(z.read(resource),prefix).read()
                for entity in page.entities:entity['matrix'][3]=offset
                entities.extend(page.entities);layers.extend(page.layers.values());issues.extend({'code':v,'sheet':title} for v in sorted(page.issues));sheets.append({'name':title,'resource':href,'placementOffset':[offset,0,0],'resourceTransform':item.attrib.get('transform')});coords=[p[0] for e in page.entities for p in e['geometry'].get('vertices',[e['geometry'].get('insertion',[0,0,0])])];offset+=max(coords,default=0)-min(coords,default=0)+5000.
    if not sheets:raise DwgError('DWF_NO_2D_SHEETS')
    issues.append({'code':'DWF_INDEXED_PALETTE_APPROXIMATE'})
    issues.append({'code':'DWF_PLOT_DISPLAY_ONLY','message':'Native 2D plot streams; CAD editing semantics, markup, clip and advanced font traits are not reconstructed.'})
    return {'source':{'name':Path(path).name,'sheets':sheets},'layers':layers,'entities':entities,'units':{'unit':'drawing-unit','status':'DWF plot coordinates; page placement explicit'},'issues':issues,'complete':False}


def read(path):
    try:return _read(path)
    except DwgError:raise
    except (zipfile.BadZipFile,ET.ParseError,KeyError,ValueError) as error:
        raise DwgError('DWF_INVALID_PACKAGE: '+type(error).__name__) from error
