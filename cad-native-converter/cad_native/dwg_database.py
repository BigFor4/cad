"""Original AC1032 database and physical page writer. No source DWG reuse."""
import binascii
import math
import struct
import zlib
from .binary import BitWriter,DwgError,crc16
from .dwg_writer import frame_object


def split_section(sentinel,data,strings=None,handles=None):
    content=BitWriter();content.raw(b'\0'*4);content.append_bits(data.getvalue(),data.position)
    if strings is not None and strings.position:
        content.append_bits(strings.getvalue(),strings.position)
        size=strings.position
        if size>=32768:
            content.raw(struct.pack('<H',size>>15));content.raw(struct.pack('<H',(size&32767)|32768))
        else:content.raw(struct.pack('<H',size))
        content.write(1,1)
    else:content.write(0,1)
    boundary=content.position
    if handles:content.append_bits(handles.getvalue(),handles.position)
    content.align();payload=bytearray(content.getvalue());struct.pack_into('<I',payload,0,boundary)
    sized=struct.pack('<II',len(payload),0)+payload
    return sentinel+sized+struct.pack('<H',crc16(sized))+bytes(v^255 for v in sentinel)


def literal_compress(data):
    """Legal R2004 LZ literal packet; no third party compressor required."""
    if len(data)<4:raise DwgError('System page needs at least four literal bytes')
    count=len(data)
    if count<=18:prefix=bytes([count-3])
    else:
        extra=count-18;prefix=bytearray([0])
        while extra>255:prefix.append(0);extra-=255
        prefix.append(extra);prefix=bytes(prefix)
    return prefix+data+b'\x11\0\0'


def encode_container(sections):
    """Write all page addresses, maps, masks and checksums from new sections."""
    order=('AcDb:XrefManifest','AcDb:AcDsPrototype_1b','AcDb:AppInfoHistory','AcDb:AppInfo','AcDb:Preview',
           'AcDb:SummaryInfo','AcDb:FileDepList','AcDb:RevHistory','AcDb:Security','AcDb:AcDbObjects',
           'AcDb:ObjFreeSpace','AcDb:Template','AcDb:Handles','AcDb:Classes','AcDb:AuxHeader','AcDb:Header')
    sections={name:sections[name] for name in order if name in sections}
    page_max=0x7400;physical=[];descriptors=[];address=256;page_id=1
    def aligned(data):return data+b'\0'*((-len(data))%32)
    for section_index,(name,data) in enumerate(sections.items()):
        section_id=len(sections)-section_index
        encoded_name=name.encode('ascii')
        if len(encoded_name)>63:raise DwgError('DWG section name too long')
        local=[]
        for offset in range(0,len(data),page_max):
            clear=data[offset:offset+page_max]
            payload=literal_compress(clear.ljust(page_max,b'\0'));size=(32+len(payload)+31)//32*32
            checksum=zlib.adler32(payload,0)&0xFFFFFFFF
            fields=[0x4163043B,section_id,len(payload),size,offset&0xFFFFFFFF,offset>>32,0,checksum]
            fields[6]=zlib.adler32(struct.pack('<8I',*fields),checksum)&0xFFFFFFFF
            mask=0x4164536B^address
            block=aligned(struct.pack('<8I',*(v^mask for v in fields))+payload)
            physical.append((page_id,block));local.append((page_id,len(payload),offset))
            page_id+=1;address+=len(block)
        descriptor=struct.pack('<QIIIIII',len(data),len(local),page_max,1,2,section_id,0)+encoded_name.ljust(64,b'\0')
        descriptor+=b''.join(struct.pack('<IIQ',*entry) for entry in local)
        descriptors.append(descriptor)
    # Descriptor zero is the documented empty section.
    empty=struct.pack('<QIIIIII',0,0,page_max,1,2,0,0)+b'\0'*64
    info=struct.pack('<5I',len(descriptors)+1,2,page_max,0,len(descriptors)+1)+empty+b''.join(descriptors)
    def system(kind,data):
        payload=literal_compress(data);header=struct.pack('<5I',kind,len(data),len(payload),2,0)
        checksum=zlib.adler32(payload,zlib.adler32(header,0))&0xFFFFFFFF
        return aligned(header[:16]+struct.pack('<I',checksum)+payload+struct.pack('<5I',kind,0,0,2,0))
    section_map_id=page_id+1
    info_page=system(0x4163003B,info);physical.append((section_map_id,info_page));address+=len(info_page)
    page_map_id=section_map_id+1;map_address=address
    map_size=32
    # The map includes its own allocated extent. Literal compression has a
    # predictable size; iterate until that extent no longer changes.
    while True:
        mapping=b''.join(struct.pack('<iI',pid,len(block)) for pid,block in physical)+struct.pack('<iI',page_map_id,map_size)
        map_page=system(0x41630E3B,mapping)
        if len(map_page)==map_size:break
        map_size=len(map_page)
    physical.append((page_map_id,map_page));end=map_address+len(map_page)
    header=bytearray(108);header[:12]=b'AcFssFcAJMB\0'
    for offset,value in ((16,108),(20,4),(36,1),(40,page_map_id),(64,len(physical)),(68,32),(72,128),(76,64),(80,page_map_id),(92,section_map_id),(96,page_map_id)):
        struct.pack_into('<I',header,offset,value)
    struct.pack_into('<Q',header,44,end-256);struct.pack_into('<Q',header,52,end)
    struct.pack_into('<Q',header,84,map_address-256)
    struct.pack_into('<I',header,104,binascii.crc32(header)&0xFFFFFFFF)
    seed=1;masked=bytearray()
    for value in header:
        seed=(seed*214013+2531011)&0xFFFFFFFF;masked.append(value^((seed>>16)&255))
    meta=bytearray(256);meta[:6]=b'AC1032';meta[12]=3;meta[17]=33
    struct.pack_into('<H',meta,19,30);struct.pack_into('<I',meta,40,128);meta[128:236]=masked
    for i in range(236,256):seed=(seed*214013+2531011)&0xFFFFFFFF;meta[i]=(seed>>16)&255
    return bytes(meta)+b''.join(block for _,block in physical)+bytes(masked)


class Database:
    def __init__(self):self.records={};self.next_handle=1;self.names={}
    def allocate(self,name):
        handle=self.next_handle;self.next_handle+=1;self.names[name]=handle;return handle
    def object(self,kind,handle,owner=0):
        r,s,h=BitWriter(),BitWriter(),BitWriter()
        r.bs(0);r.bl(0);r.write(1,1);r.write(0,1);h.handle(owner,code=4)
        return r,s,h
    def store(self,kind,handle,streams):self.records[handle]=frame_object(kind,handle,*streams)
    def control(self,kind,handle,entries=(),extra=()):
        r,s,h=self.object(kind,handle);r.bl(len(entries))
        if kind==68:r.u8(0) # R2007+ count of additional DIMSTYLE handles.
        for target in entries:h.handle(target,code=2)
        for target in extra:h.handle(target,code=3)
        self.store(kind,handle,(r,s,h))
    def group(self,handle,owner,description,members,selectable=True):
        """Named AcDbGroup: hard pointers to its top-level member entities."""
        # Owned by ACAD_GROUP, with that dictionary as its persistent reactor (as AutoCAD writes groups).
        r,s,h=BitWriter(),BitWriter(),BitWriter()
        r.bs(0);r.bl(1);r.write(1,1);r.write(0,1);h.handle(owner,code=4);h.handle(owner,code=4)
        s.tu(description);r.bs(0);r.bs(int(bool(selectable)));r.bl(len(members))
        for target in members:h.handle(target,code=5)
        self.store(72,handle,(r,s,h))
    def dictionary(self,handle,entries,owner=0,default=None):
        r,s,h=self.object(42,handle,owner);r.bl(len(entries));r.bs(1);r.u8(1)
        for name,target in entries:s.tu(name);h.handle(target,code=3)
        if default is not None:h.handle(default,code=5)
        self.store(500 if default is not None else 42,handle,(r,s,h))
    def layer(self,handle,control,name,color,linetype,flags=0,lineweight=31,plot=True):
        # Layer lineweight is a 0..23 table index or 31 (Default); 29/30 are
        # entity-only ByLayer/ByBlock codes and AutoCAD shows them as -0.01 mm.
        if type(lineweight)!=int or not (0<=lineweight<=23 or lineweight==31):lineweight=31
        r,s,h=self.object(51,handle,control);s.tu(name);r.bs(0);r.bs(16*bool(plot)|flags|(lineweight<<5))
        if isinstance(color,dict):
            method=color.get('colorMethod',194 if 'rgb' in color else 195)
            value=color.get('rgb',color.get('aci',7))
        else:method,value=194,color
        r.bs(0);r.bl(((method<<24)|value)-0x100000000);r.u8(0)
        for target in (0,0,0,linetype):h.handle(target,code=5)
        self.store(51,handle,(r,s,h))
    def style(self,handle,control,name,font):
        r,s,h=self.object(53,handle,control);s.tu(name);r.bs(0);r.write(0,1);r.write(0,1)
        for value in (0.,1.,0.):r.bd(value)
        r.u8(0);r.bd(1.);s.tu(font);s.tu('');h.handle(0,code=5)
        self.store(53,handle,(r,s,h))
    def linetype(self,handle,control,name,description='',dashes=()):
        """LTYPE table record. A dash is a length, or a dict for a text element:
        {length, text, style (STYLE handle), offset [x,y], scale (height), rotation, flags (2, or 3 = absolute)}.
        Text lives in the R2007+ 512-byte UTF-16 strings area; its shape code is the character offset."""
        dashes=[d if isinstance(d,dict) else {'length':d} for d in dashes]
        def finite(v):return type(v) in (int,float) and math.isfinite(v)
        area=bytearray();texts=[]
        for dash in dashes:
            text=dash.get('text')
            if text is None:texts.append(None);continue
            if not isinstance(text,str) or not text or '\0' in text or dash.get('flags',2)&~1!=2:raise DwgError('Invalid DWG linetype text')
            texts.append(len(area)//2);area.extend((text+'\0').encode('utf-16-le'))
        if len(dashes)>255 or len(area)>512 or not all(finite(d.get('length')) and finite(d.get('scale',1.)) and finite(d.get('rotation',0.))
                and len(d.get('offset',[0.,0.]))==2 and all(finite(v) for v in d.get('offset',[0.,0.])) for d in dashes):
            raise DwgError('Invalid DWG linetype pattern')
        r,s,h=self.object(57,handle,control);s.tu(name);r.bs(0);s.tu(description);r.bd(float(sum(abs(d['length']) for d in dashes)));r.u8(65);r.u8(len(dashes))
        for dash,offset in zip(dashes,texts):
            x,y=dash.get('offset',[0.,0.])
            r.bd(float(dash['length']));r.bs(offset or 0);r.raw(struct.pack('<2d',float(x),float(y)))
            r.bd(float(dash.get('scale',1.)));r.bd(float(dash.get('rotation',0.)));r.bs(int(dash.get('flags',2)) if offset is not None else 0)
        if area:r.raw(bytes(area)+b'\0'*(512-len(area)))
        h.handle(0,code=5)
        for dash,offset in zip(dashes,texts):h.handle(dash.get('style',0) if offset is not None else 0,code=5)
        self.store(57,handle,(r,s,h))
    def block(self,handle,control,name,begin,end,entities,layout,base=(0.,0.,0.),inserts=(),anonymous=False,units=0):
        r,s,h=self.object(49,handle,control);s.tu(name);r.bs(0)
        r.write(int(anonymous),1)
        for _ in range(4):r.write(0,1)
        r.bl(len(entities));r.point(list(base));s.tu('')
        for _ in inserts:r.u8(1) # one non-zero byte per referencing INSERT handle
        r.u8(0);s.tu('');r.bl(0);r.bs(units);r.write(1,1);r.u8(0)
        h.handle(0,code=5);h.handle(begin,code=3)
        for target in entities:h.handle(target,code=3)
        h.handle(end,code=3)
        for target in inserts:h.handle(target,code=4)
        h.handle(layout,code=5)
        self.store(49,handle,(r,s,h))
    def layout(self,handle,owner,name,block,bounds):
        r,s,h=self.object(82,handle,owner)
        s.tu('');s.tu('');r.bs(0)
        for value in (0.,0.,0.,0.,420.,297.):r.bd(value)
        s.tu('');r.bd(0.);r.bd(0.);r.bs(1);r.bs(0);r.bs(1)
        for _ in range(4):r.bd(0.)
        r.bd(1.);r.bd(1.);s.tu('');r.bs(16);r.bd(1.);r.bd(0.);r.bd(0.)
        r.bs(0);r.bs(2);r.bs(300);s.tu(name);r.bl(0 if name=='Model' else 1);r.bs(1)
        r.point([0.,0.,0.]);r.raw(struct.pack('<4d',0.,0.,420.,297.));r.point([0.,0.,0.])
        r.point([1.,0.,0.]);r.point([0.,1.,0.]);r.bd(0.);r.bs(0)
        r.point(bounds[0]);r.point(bounds[1]);r.bl(0)
        for target,code in ((0,5),(0,4),(block,4),(0,4),(0,5),(0,5)):h.handle(target,code=code)
        self.store(82,handle,(r,s,h))
    def dimstyle(self,handle,control,textstyle):
        r,s,h=self.object(69,handle,control);s.tu('STANDARD');r.bs(0);s.tu('');s.tu('')
        def doubles(values):
            for v in values:r.bd(v)
        def shorts(values):
            for v in values:r.bs(v)
        def bits(values):
            for v in values:r.write(v,1)
        def color():r.bs(0);r.bl(-1023410176);r.u8(0)
        doubles([1.,2.5,.625,3.75,1.25,0.,0.,0.,0.,1.,math_pi_quarter()]);r.bs(0);color()
        bits([0]*6);shorts([1,0,0,0]);doubles([2.5,2.5,0.,25.4,1.,0.,1.,.625,0.])
        bits([0]);r.bs(2);bits([1,0,0,0]);color();color();color()
        shorts([0,2,2,2,2,0,0,2,46,0,0]);bits([0,0]);shorts([0,0,0,0]);bits([0]);r.bs(3)
        bits([0,0]);r.bd(1.);s.tu('');r.bd(1.);s.tu('');shorts([-1,-1]);bits([0])
        h.handle(0,code=5);h.handle(textstyle,code=5)
        for _ in range(7):h.handle(0,code=5)
        self.store(69,handle,(r,s,h))
    def viewport(self,handle,control,bounds):
        r,s,h=self.object(65,handle,control);s.tu('*ACTIVE');r.bs(0)
        height=max(bounds[1][1]-bounds[0][1],bounds[1][0]-bounds[0][0],1.)*1.1
        r.bd(height);r.bd(1.6);r.raw(struct.pack('<2d',*(sum(b[k] for b in bounds)/2 for k in (0,1))))
        r.point([0.,0.,0.]);r.point([0.,0.,1.]);r.bd(0.);r.bd(50.);r.bd(0.);r.bd(0.)
        r.write(0,4);r.u8(0);r.write(1,1);r.u8(1);r.bd(.5);r.bd(.5)
        r.bs(7);r.bl(-1023410176);r.u8(0)
        r.raw(struct.pack('<4d',0.,0.,1.,1.));r.write(0,1);r.bs(100);r.write(1,1);r.write(3,2);r.write(0,1)
        r.raw(struct.pack('<2d',10.,10.));r.write(0,1);r.write(0,1);r.bs(0);r.bd(0.)
        r.raw(struct.pack('<4d',0.,0.,10.,10.));r.write(0,1);r.write(1,1)
        r.point([0.,0.,0.]);r.point([1.,0.,0.]);r.point([0.,1.,0.]);r.bd(0.);r.bs(0);r.bs(0);r.bs(5)
        for code in (5,4,5,3,5,5):h.handle(0,code=code)
        self.store(65,handle,(r,s,h))


def header_section(names,handseed,bounds,units=0,number_format=None,linetype_scale=1.):
    """Serialize the R2018 header variable streams for a new model database."""
    r,s,h=BitWriter(),BitWriter(),BitWriter()
    def bits(values):
        for v in values:r.write(v,1)
    def doubles(values):
        for v in values:r.bd(v)
    def shorts(values):
        for v in values:r.bs(v)
    def longs(values):
        for v in values:r.bl(v)
    def strings(values):
        for v in values:s.tu(v)
    def ref(name=None,code=5):h.handle(names.get(name,0),code=code)
    def color(aci=256):r.bs(aci);r.bl(-1023410176);r.u8(0) # CMC ByLayer method C3
    r.bll(0);doubles([412148564080.,1.,1.,1.]);strings(['']*4);longs([24,0])
    bits([1,1,0,0,1,1,0,1,0,0,1,0,0,0,0,1,1,0,1,0,0])
    numbers=number_format if isinstance(number_format,dict) else {}
    def setting(key,default,low,high):
        value=numbers.get(key,default)
        return value if type(value) is int and low<=value<=high else default
    shorts([1,3020,setting('linearUnits',2,1,5),setting('linearPrecision',4,0,8),setting('angularUnits',0,0,4),setting('angularPrecision',0,0,8),1,0]);longs([0,0,0])
    shorts([0,0,0,0,0,8,6,6,6,6,6,6,3,70,0,64,4,0,50])
    if type(linetype_scale) not in (int,float) or not 0<linetype_scale<1e12:linetype_scale=1.
    doubles([float(linetype_scale),2.5,1.,.1,0.,0.,0.,0.,0.,0.,0.,0.,0.,0.,0.,0.,0.,0.,.5,1.,1.])
    s.tu('') # MENUNAME remains in the split Unicode stream in AC1032.
    longs([2461344,0,2461344,0,0,0,0,0,0,0,0]);color();r.handle(handseed,code=0)
    for name in ('layer0','standard','bylayer','material','dimstyle','mlinestyle'):ref(name)
    r.bd(0.)
    for model in (False,True):
        r.point([0.,0.,0.]);r.point(bounds[0]);r.point(bounds[1]);r.raw(struct.pack('<4d',0.,0.,420.,297.))
        r.bd(0.);r.point([0.,0.,0.]);r.point([1.,0.,0.]);r.point([0.,1.,0.]);ref();ref();r.bs(0);ref()
        for _ in range(6):r.point([0.,0.,0.])
    strings(['','']);doubles([1.,2.5,.625,3.75,1.25,0.,0.,0.,0.,1.,math_pi_quarter()]);r.bs(0);color()
    bits([0]*6);shorts([1,0,0,0]);doubles([2.5,2.5,0.,25.4,1.,0.,1.,.625]);r.bd(0.)
    bits([0]);r.bs(2);bits([1,0,0,0]);color();color();color()
    shorts([0,2,2,2,2,0,0,2,46,0,0]);bits([0,0]);shorts([0,0,0,0]);bits([0]);r.bs(3)
    bits([0,0]);r.bd(1.);s.tu('');r.bd(1.);s.tu('')
    ref('standard')
    for _ in range(7):ref()
    shorts([-1,-1])
    for name in ('blocks','layers','styles','linetypes','views','ucs','vports','appids','dimstyles'):ref(name,3)
    ref('groups');ref('mlines');ref('root',3);shorts([1,70]);strings(['',''])
    for name in ('layouts','plotsettings','plotstyles','materials','colors','visualstyles',None):ref(name)
    r.bl(0x2800);shorts([units,0]);strings(['{00000000-0000-0000-0000-000000000000}']*2)
    for v in (127,0,0,0,2,0):r.u8(v)
    shorts([257,7]);r.u8(0);r.u8(0);s.tu('')
    for name in ('paperspace','modelspace','bylayer','byblock','continuous'):ref(name)
    bits([0]);longs([0,0]);doubles([0.,2.,6.,2.,50.,0.]);r.u8(0);r.u8(0)
    doubles([.25,4.,math_pi_quarter(),math_pi_quarter(),1.,1.]);r.bs(7);r.u8(1)
    doubles([0.,0.,0.]);r.bl(0)
    for v in (1,1,2,0):r.u8(v)
    bits([0]);color(1);ref();ref();ref();r.u8(0);r.bd(0.)
    return split_section(bytes.fromhex('cf7b1f23fdde38a95f7c68b84e6d335f'),r,s,h)


def math_pi_quarter():return 0.7853981633974483


def classes_section():
    r,s=BitWriter(),BitWriter();r.bs(500);r.u8(0);r.u8(0);r.write(1,1)
    r.bs(500);r.bs(0)
    for value in ('ObjectDBX Classes','AcDbDictionaryWithDefault','ACDBDICTIONARYWDFLT'):s.tu(value)
    r.write(0,1);r.bs(499);r.bl(1);r.bs(22);r.bl(42);r.bl(0);r.bl(0)
    return split_section(bytes.fromhex('8da1c4b8c4a9f8c5c0dcf45fe7cfb68a'),r,s)+b'\0'*8


def auxiliary_header(handseed):
    data=bytearray(b'\xff\x77\x01')
    data.extend(struct.pack('<HHIiHHI',33,0,1,-1,1,0,0))
    data.extend(struct.pack('<10H',33,0,33,0,5,0x893,5,0x893,0,1))
    data.extend(bytes(20));data.extend(struct.pack('<2d',2461344.,2461344.))
    data.extend(struct.pack('<iIHH8I3H',handseed if handseed<0x7fffffff else -1,0,0,1,0,0,0,1,0,0,0,0,0,0,0))
    return bytes(data)


def app_info():
    def string(value):
        raw=(value+'\0').encode('utf-16-le');return struct.pack('<H',len(raw)//2)+raw
    return (struct.pack('<I',2)+string('AppInfoDataList')+struct.pack('<I',3)+bytes(16)+string('0.1')+
            bytes(16)+string('Original Python DWG writer')+bytes(16)+string('CAD Native')+string('0.1'))
