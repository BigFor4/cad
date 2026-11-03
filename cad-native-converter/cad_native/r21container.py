"""Original AC1021 container, systematic RS validation without error correction."""

import struct
import zlib
from .binary import DwgError,unpack
from .container import Container
from .r21codec import decompress_r21,rs_data,crc64,seed64,decode_seed


def _multipliers(polynomial,roots):
    powers=[1]
    for _ in range(254):
        value=powers[-1]<<1
        powers.append(value^(polynomial if value&256 else 0))
    logs={v:i for i,v in enumerate(powers)}
    return [bytes(0 if not v else powers[(logs[v]+root)%255] for v in range(256)) for root in roots]


SYSTEM_CHECKS=_multipliers(0x169,range(239,255))
DATA_CHECKS=_multipliers(0x11D,range(251,255))


_SYNDROME_POWERS={}


def _syndrome_powers(table):
    """Translate tables multiplying by table-constant**e for e=0..254."""
    powers=_SYNDROME_POWERS.get(table)
    if powers is None:
        powers=[bytes(range(256))]
        for _ in range(254):powers.append(powers[-1].translate(table))
        _SYNDROME_POWERS[table]=powers
    return powers


def verified_rs(raw,blocks,k,interleaved=True):
    if blocks<1 or blocks*255>len(raw):
        raise DwgError('Truncated R21 Reed-Solomon page')
    tables=SYSTEM_CHECKS if k==239 else DATA_CHECKS
    # Row i holds codeword byte i of every lane. Horner's syndrome is the XOR
    # of each byte times constant**(254-i); GF(256) products are byte-wise, so
    # one translated row checks all lanes and XOR-folding never carries.
    if interleaved:
        rows=[raw[i*blocks:(i+1)*blocks] for i in range(255)]
    else:
        base=blocks*k;parity=255-k
        rows=[raw[i:base:k] for i in range(k)]+[raw[base+i:base+blocks*parity:parity] for i in range(parity)]
    lane=blocks*8
    for table in tables:
        powers=_syndrome_powers(table)
        value=int.from_bytes(b''.join([row.translate(powers[254-i]) for i,row in enumerate(rows)]),'little')
        width=lane*128
        while width>=lane:
            value=(value>>width)^(value&((1<<width)-1));width>>=1
        if value:
            raise DwgError('RS_SYNDROME_MISMATCH: corrupt R21 codeword; correction not implemented')
    return rs_data(raw,blocks,k,interleaved)


def data_checksum(payload,seed=0):
    initial=((seed+len(payload))*214013+2531011)&0xFFFFFFFF
    complete=len(payload)//8*8
    permuted=bytearray(complete)
    for target,source in enumerate((6,7,4,5,2,3,0,1)):
        permuted[target:complete:8]=payload[source:complete:8]
    tail=payload[complete:]
    if len(tail)>=4:
        tail=tail[2:4]+tail[:2]+tail[4:]
    return zlib.adler32(tail,zlib.adler32(permuted,initial))&0xFFFFFFFF


class R21Container(Container):
    def __init__(self,data,max_section=256*1024*1024,max_total=512*1024*1024):
        self.data,self.max_section,self.max_total=data,max_section,max_total
        self.version='AC1021';self.integrity=[];self._cache={}
        if len(data)<1152 or data[:6]!=b'AC1021':
            raise DwgError('Invalid AC1021 header')
        if unpack('<I',data,24)[0]&3:
            raise DwgError('Encrypted AC1021 is not supported')
        decoded=verified_rs(data[128:128+765],3,239)
        self.integrity.append('r21-header-rs-syndromes')
        length=unpack('<i',decoded,24)[0]
        if abs(length)>len(decoded)-32:
            raise DwgError('Invalid R21 encoded file header size')
        header=decompress_r21(decoded[32:32+length],272) if length>0 else decoded[32:32-length]
        if len(header)!=272 or unpack('<Q',header,8)[0]!=len(data):
            raise DwgError('R21 file size/header mismatch')
        self.header=header
        self.check('r21-header-crc64',crc64(header[:264]+b'\0'*8,seed64(0,272,2),False),unpack('<Q',header,264)[0])
        self.check('r21-header-compressed-crc64',crc64(decoded[32:32+abs(length)],seed64(0,abs(length),2),False),unpack('<Q',decoded,16)[0])
        q=lambda off:unpack('<Q',header,off)[0]
        page_map=self.system(1152+q(56),q(80),q(88),q(24),decode_seed(q(32)),q(16),q(128))
        if len(page_map)%16:
            raise DwgError('Invalid R21 page map length')
        self.pages={};address=1152
        for cursor in range(0,len(page_map),16):
            size,page_id=unpack('<Qq',page_map,cursor)
            if not size or address>=len(data) or page_id in self.pages:
                raise DwgError('Invalid R21 page map extent')
            self.pages[page_id]=(address,size)
            address+=size
        map_id=q(192)
        if map_id not in self.pages:
            raise DwgError('R21 section map page missing')
        info=self.system(self.pages[map_id][0],q(176),q(200),q(216),decode_seed(q(224)),q(208),q(168))
        cursor=0;total=0;self.sections={}
        while cursor<len(info):
            size,maximum,encryption,hashcode,name_length,unknown,encoding,npages=unpack('<8Q',info,cursor)
            cursor+=64
            if name_length>1024 or npages>100000:
                raise DwgError('R21 section descriptor limit')
            n=name_length
            name=info[cursor:cursor+n].decode('utf-16-le').rstrip('\0')
            cursor+=n
            pages=[]
            for _ in range(npages):
                offset,physical,pid,uncompressed,compressed,checksum,crc=unpack('<7Q',info,cursor)
                cursor+=56
                pages.append({'pageId':pid,'offset':offset,'physicalSize':physical,'size':uncompressed,'storedSize':compressed,'checksum':checksum,'crc64':crc})
            total+=size
            if size>max_section or total>max_total or maximum>max_section:
                raise DwgError('R21 allocation exceeds budget')
            if name in self.sections:
                raise DwgError('Duplicate R21 section')
            self.sections[name]={'name':name,'size':size,'pageMax':maximum,'encrypted':encryption,'encoding':encoding,'pages':pages}

    def system(self,address,compressed,expanded,repeats,seed,compressed_crc,expanded_crc):
        aligned=(compressed+7)//8*8
        blocks=(aligned*repeats+238)//239
        if blocks*255>len(self.data)-address or expanded>self.max_section or compressed>self.max_section:
            raise DwgError('R21 system page exceeds bounds')
        payload=verified_rs(self.data[address:address+blocks*255],blocks,239)[:compressed]
        self.integrity.append(f'r21-system-{address:#x}-rs-syndromes')
        self.check(f'r21-system-{address:#x}-compressed-crc64',crc64(payload,seed64(seed,len(payload))),compressed_crc)
        result=decompress_r21(payload,expanded,self.max_section) if compressed<expanded else payload[:expanded]
        self.check(f'r21-system-{address:#x}-expanded-crc64',crc64(result,seed64(seed,len(result))),expanded_crc)
        return result

    def read(self,name):
        if name in self._cache:return self._cache[name]
        s=self.sections[name]
        if s['encrypted'] == 1:
            raise DwgError(f'Encrypted R21 section: {name}')
        if s['encrypted'] not in (0, 2):
            raise DwgError(f'Invalid R21 section encryption enum: {name}')
        # Enum 2 is unspecified/unknown, not proof of password encryption.
        # Decode normally, but every RS/CRC64/expanded checksum below remains mandatory.
        output=bytearray(s['size']);spans=[]
        for p in s['pages']:
            address,allocated=self.pages[p['pageId']]
            stored,expanded=p['storedSize'],p['size']
            blocks=((stored+7)//8*8+250)//251
            extent=blocks*255 if s['encoding']==4 else stored
            if extent>allocated or expanded>self.max_section:
                raise DwgError('Invalid R21 data page size')
            raw=self.data[address:address+extent]
            if s['encoding']==4:
                payload=verified_rs(raw,blocks,251,True)[:stored]
                self.integrity.append(f'{name}/r21-page-{p["pageId"]}/rs-syndromes')
            elif s['encoding']==1:
                payload=raw[:stored]
            else:
                raise DwgError(f'Unsupported R21 page encoding {s["encoding"]}')
            seed=unpack('<Q',self.header,240)[0]
            self.check(f'{name}/r21-page-{p["pageId"]}/crc64',crc64(payload,seed64(seed,len(payload))),p['crc64'])
            decoded=decompress_r21(payload,expanded,self.max_section) if stored<expanded else payload[:expanded]
            self.check(f'{name}/r21-page-{p["pageId"]}/data',data_checksum(decoded,seed),p['checksum'])
            start,end=p['offset'],p['offset']+expanded
            if end>s['size'] or any(start<b and a<end for a,b in spans):
                raise DwgError('Invalid R21 logical page span')
            output[start:end]=decoded;spans.append((start,end))
        self._cache[name]=bytes(output)
        return self._cache[name]
