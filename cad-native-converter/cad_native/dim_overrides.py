"""Bounded DSTYLE numeric/handle override reader; EED is data, never instructions."""
import struct
from .binary import DwgError


def read(records):
    result={}
    for record in records:
        raw=bytes.fromhex(record.get('rawHex',''))
        if len(raw)<3 or raw[0]!=0:continue
        length=int.from_bytes(raw[1:3],'little');end=3+length*2
        if end>len(raw) or raw[3:end].decode('utf-16-le')!='DSTYLE':continue
        cursor=end;key=None
        while cursor<len(raw):
            code=raw[cursor];cursor+=1
            if code==2:
                if cursor>=len(raw):raise DwgError('DSTYLE_EED_TRUNCATED')
                cursor+=1;continue
            sizes={70:2,71:4,40:8,41:8,42:8,5:8}
            size=sizes.get(code)
            if size is None or cursor+size>len(raw):raise DwgError('DSTYLE_EED_UNSUPPORTED')
            data=raw[cursor:cursor+size];cursor+=size
            value=(int.from_bytes(data,'big') if code==5 else struct.unpack('<d',data)[0] if code in (40,41,42) else int.from_bytes(data,'little',signed=True))
            if key is None:
                if code!=70:raise DwgError('DSTYLE_EED_EXPECTED_KEY')
                key=value
            else:
                result[key]=value;key=None
        if key is not None:raise DwgError('DSTYLE_EED_MISSING_VALUE')
    return result
