"""Bounded DWG binary primitives, independently implemented from format descriptions."""

import math
import struct


class DwgError(ValueError):
    pass


def unpack(fmt, data, offset=0):
    size = struct.calcsize(fmt)
    if offset < 0 or offset + size > len(data):
        raise DwgError(f"Binary read outside buffer: offset={offset}, size={size}, available={len(data)}")
    return struct.unpack_from(fmt, data, offset)


_DOUBLE = struct.Struct('<d').unpack


class Bits:
    def __init__(self, data, position=0, end=None):
        self.data = data
        self.position = position
        self.end = len(data) * 8 if end is None else end
        if not 0 <= position <= self.end <= len(data) * 8:
            raise DwgError("Invalid bit stream bounds")

    def read(self, count):
        position = self.position
        end = position + count
        if count < 0 or end > self.end:
            raise DwgError(f"Bit read outside stream at {position}, length {count}, end {self.end}")
        self.position = end
        # MSB-first bits of the covering bytes; most reads stay inside one byte.
        first = position >> 3
        shift = ((first + 1) << 3) - end
        if shift >= 0 and count:
            return (self.data[first] >> shift) & ((1 << count) - 1)
        last = (end + 7) >> 3
        return (int.from_bytes(self.data[first:last], 'big') >> ((last << 3) - end)) & ((1 << count) - 1)

    def raw(self, count):
        # A native double/string is a contiguous bit span, even when it starts
        # between bytes. Read it in one bounded operation rather than calling
        # the Python bit reader once for every byte of every entity.
        position = self.position
        end = position + count * 8
        if count < 0 or end > self.end:
            raise DwgError(f"Bit read outside stream at {position}, length {count * 8}, end {self.end}")
        if not count:return b''
        first = position >> 3
        shift = position & 7
        if not shift:
            result = self.data[first:first + count]
        else:
            value = int.from_bytes(self.data[first:first + count + 1], 'big')
            result = ((value >> (8 - shift)) & ((1 << (count * 8)) - 1)).to_bytes(count, 'big')
        self.position = end
        return result

    def u8(self):
        position = self.position
        if position + 8 > self.end:
            raise DwgError(f"Bit read outside stream at {position}, length 8, end {self.end}")
        self.position = position + 8
        first = position >> 3
        shift = position & 7
        if not shift:
            return self.data[first]
        return (((self.data[first] << 8) | self.data[first + 1]) >> (8 - shift)) & 255

    def u16(self):
        return int.from_bytes(self.raw(2), 'little')

    def u32(self):
        return int.from_bytes(self.raw(4), 'little')

    def double(self):
        value = _DOUBLE(self.raw(8))[0]
        if not math.isfinite(value):
            raise DwgError("Non-finite geometry number")
        return value

    def bs(self):
        code = self.read(2)
        if code == 0:
            return int.from_bytes(self.raw(2), 'little', signed=True)
        return self.u8() if code == 1 else (0 if code == 2 else 256)

    def bl(self):
        code = self.read(2)
        if code == 0:
            return int.from_bytes(self.raw(4), 'little', signed=True)
        if code == 3:
            raise DwgError("Reserved bitlong encoding")
        return self.u8() if code == 1 else 0

    def bd(self):
        code = self.read(2)
        if code == 3:
            raise DwgError("Reserved bitdouble encoding")
        return self.double() if code == 0 else (1.0 if code == 1 else 0.0)

    def point(self):
        return [self.bd(), self.bd(), self.bd()]

    def dd(self, default):
        code = self.read(2)
        if code == 0:
            return default
        if code == 3:
            return self.double()
        raw = bytearray(struct.pack('<d', default))
        if code == 1:
            raw[:4] = self.raw(4)
        else:
            raw[4:6] = self.raw(2)
            raw[:4] = self.raw(4)
        value = struct.unpack('<d', raw)[0]
        if not math.isfinite(value):
            raise DwgError("Non-finite default double")
        return value

    def extrusion(self):
        return [0.0, 0.0, 1.0] if self.read(1) else self.point()

    def thickness(self):
        return 0.0 if self.read(1) else self.bd()

    def bll(self):
        n = self.read(3)
        return int.from_bytes(self.raw(n), 'little')

    def handle(self, base=0):
        tag = self.u8()
        code, length = tag >> 4, tag & 15
        if length > 8:
            raise DwgError("Handle exceeds 64 bits")
        value = int.from_bytes(self.raw(length), 'big')
        if code == 6:
            return base + 1
        if code == 8:
            return base - 1
        if code == 10:
            return base + value
        if code == 12:
            return base - value
        if code not in (0, 2, 3, 4, 5):
            raise DwgError(f"Unsupported handle reference code {code}")
        return value

    def tu(self):
        length = self.bs()
        if not 0 <= length <= 32767:
            raise DwgError("Invalid Unicode string length")
        try:
            return self.raw(length * 2).decode('utf-16-le')
        except UnicodeDecodeError as error:
            raise DwgError("Invalid UTF-16 object string") from error


class BitWriter:
    """Bounded little-endian DWG bit-code writer, MSB-first within each byte."""

    def __init__(self):
        self.data=bytearray()
        self.position=0

    def write(self,value,count):
        if type(value)!=int or count<0 or value<0 or (count==0 and value) or (count and value >= (1<<count)):
            raise DwgError('Invalid bit value/width')
        end=self.position+count
        if end>2**31:raise DwgError('DWG bit stream exceeds writer limit')
        needed=(end+7)//8
        if needed>len(self.data):self.data.extend(b'\0'*(needed-len(self.data)))
        for shift in range(count-1,-1,-1):
            if (value>>shift)&1:self.data[self.position>>3]|=1<<(7-(self.position&7))
            self.position+=1

    def raw(self,value):
        data=bytes(value)
        if not data:return
        if self.position&7:
            for byte in data:self.write(byte,8)
        else:
            end=self.position+len(data)*8
            if end>2**31:raise DwgError('DWG bit stream exceeds writer limit')
            self.data.extend(data);self.position=end

    def append_bits(self,data,count):
        if type(count)!=int or count<0 or count>len(data)*8:raise DwgError('Invalid bit span')
        source=Bits(data,0,count)
        while source.position<count:
            take=min(32,count-source.position)
            self.write(source.read(take),take)

    def u8(self,value):
        if type(value)!=int or not 0<=value<=255:raise DwgError('Invalid unsigned byte')
        self.write(value,8)

    def bs(self,value):
        if type(value)!=int or not -32768<=value<=32767:raise DwgError('Invalid bit-short')
        if value==0:self.write(2,2)
        elif value==256:self.write(3,2)
        elif 0<=value<=255:self.write(1,2);self.u8(value)
        else:self.write(0,2);self.raw(struct.pack('<h',value))

    def bl(self,value):
        if type(value)!=int or not -2147483648<=value<=2147483647:raise DwgError('Invalid bit-long')
        if value==0:self.write(2,2)
        elif 0<=value<=255:self.write(1,2);self.u8(value)
        else:self.write(0,2);self.raw(struct.pack('<i',value))

    def bd(self,value):
        if type(value) not in (int,float) or not math.isfinite(value):raise DwgError('Invalid bit-double')
        if value==0:self.write(2,2)
        elif value==1:self.write(1,2)
        else:self.write(0,2);self.raw(struct.pack('<d',value))

    def dd(self,value,default):
        if type(value) not in (int,float) or not math.isfinite(value):raise DwgError('Invalid default-double')
        if value==default:self.write(0,2)
        else:self.write(3,2);self.raw(struct.pack('<d',value))

    def point(self,value):
        if not isinstance(value,(tuple,list)) or len(value)!=3:raise DwgError('Invalid 3D point')
        for component in value:self.bd(component)

    def bll(self,value):
        if type(value)!=int or value<0:raise DwgError('Invalid bit-long-long')
        length=max(0,(value.bit_length()+7)//8)
        if length>7:raise DwgError('Bit-long-long exceeds DWG limit')
        self.write(length,3);self.raw(value.to_bytes(length,'little'))

    def handle(self,value,base=0,code=None):
        if type(value)!=int or type(base)!=int or not 0<=value<2**64 or not 0<=base<2**64:raise DwgError('Invalid handle')
        if code is not None:
            if code not in (0,2,3,4,5):raise DwgError('Invalid absolute handle reference code')
            length=(value.bit_length()+7)//8
            self.u8((code<<4)|length)
            if length:self.raw(value.to_bytes(length,'big'))
            return
        if value==0:
            self.u8(0);return
        delta=value-base
        if delta==1:code,length=6,0
        elif delta==-1:code,length=8,0
        elif 0<delta<2**64:code,length=10,max(1,(delta.bit_length()+7)//8);value=delta
        elif -2**64<delta<0:code,length=12,max(1,((-delta).bit_length()+7)//8);value=-delta
        else:code,length=0,(value.bit_length()+7)//8
        if length>8:raise DwgError('Handle exceeds 64 bits')
        self.u8((code<<4)|length)
        if length:self.raw(int(value).to_bytes(length,'big'))

    def tu(self,value):
        if not isinstance(value,str):raise DwgError('Invalid DWG Unicode string')
        encoded=value.encode('utf-16-le')
        if len(encoded)//2>32767:raise DwgError('DWG Unicode string exceeds limit')
        self.bs(len(encoded)//2);self.raw(encoded)

    def align(self):
        if self.position&7:self.write(0,8-(self.position&7))

    def getvalue(self):
        return bytes(self.data)


def encode_modular(value,signed=False):
    if type(value)!=int:raise DwgError('Invalid modular integer')
    negative=signed and value<0
    magnitude=abs(value) if signed else value
    if magnitude<0:raise DwgError('Invalid unsigned modular integer')
    result=bytearray()
    while magnitude>=(64 if signed else 128):
        result.append(0x80|(magnitude&0x7F));magnitude>>=7
    result.append(magnitude|(0x40 if negative else 0))
    return bytes(result)


def encode_modular_short(value):
    if type(value)!=int or value<0 or value>=1<<45:raise DwgError('Invalid modular short')
    result=bytearray()
    while value>=1<<15:
        result.extend(struct.pack('<H',0x8000|(value&0x7FFF)));value>>=15
    result.extend(struct.pack('<H',value))
    return bytes(result)


def encode_dwg_object(type_code,handle,fields,strings=None,handle_stream=None):
    """Frame one AC1021+ object from its bit, string, and handle streams."""
    if not isinstance(fields,BitWriter) or (strings is not None and not isinstance(strings,BitWriter)) or (handle_stream is not None and not isinstance(handle_stream,BitWriter)):
        raise DwgError('DWG object streams must be BitWriter instances')
    if type(type_code)!=int or not 0<=type_code<=65535:raise DwgError('Invalid DWG object type')
    if type_code<=255:
        prefix=BitWriter();prefix.write(0,2);prefix.u8(type_code)
    elif 496<=type_code<=751:
        prefix=BitWriter();prefix.write(1,2);prefix.u8(type_code-496)
    else:
        prefix=BitWriter();prefix.write(2,2);prefix.raw(struct.pack('<H',type_code))
    prefix.handle(handle,code=0)
    prefix.append_bits(fields.getvalue(),fields.position)
    if strings is not None and strings.position:
        size=strings.position
        if size>=1<<30:raise DwgError('DWG object string stream exceeds writer limit')
        prefix.append_bits(strings.getvalue(),size)
        # Sizes from 32768 bits use a high word before the flagged low word.
        if size>32767:prefix.raw(struct.pack('<H',size>>15));prefix.raw(struct.pack('<H',(size&32767)|32768))
        else:prefix.raw(struct.pack('<H',size))
        prefix.write(1,1)
    else:
        prefix.write(0,1)
    refs=handle_stream or BitWriter()
    payload_writer=BitWriter()
    payload_writer.append_bits(prefix.getvalue(),prefix.position)
    payload_writer.append_bits(refs.getvalue(),refs.position)
    unpadded_bits=payload_writer.position
    payload_writer.align()
    payload=payload_writer.getvalue()
    # The recorded handle-stream span includes final zero padding. This keeps
    # the reader's `object_size_bits - handle_bits` boundary at prefix.position.
    handle_bit_count=unpadded_bits-prefix.position+(len(payload)*8-unpadded_bits)
    size=len(payload)
    if size>0x7FFFFFFF:raise DwgError('DWG object exceeds modular-size limit')
    handle_bits=encode_modular(handle_bit_count)
    size_bits=encode_modular_short(size)
    framed=size_bits+handle_bits+payload
    return framed+struct.pack('<H',crc16(framed))


def _crc16_table():
    result=[]
    for byte in range(256):
        value=byte
        for _ in range(8):
            value=(value>>1) ^ (0xA001 if value&1 else 0)
        result.append(value)
    return tuple(result)


CRC16_TABLE=_crc16_table()


def crc16(data, seed=0xC0C1):
    value=seed
    for byte in data:
        value=(value>>8)^CRC16_TABLE[(value^byte)&255]
    return value


def modular(data, offset, signed=False, end=None):
    end = len(data) if end is None else end
    value = 0
    for shift in range(0, 70, 7):
        if offset >= end:
            raise DwgError("Truncated modular integer")
        byte = data[offset]
        offset += 1
        if not byte & 128:
            magnitude = value | ((byte & (63 if signed else 127)) << shift)
            return (-magnitude if signed and byte & 64 else magnitude), offset
        value |= (byte & 127) << shift
    raise DwgError("Modular integer exceeds limit")


def modular_short(data, offset):
    value = 0
    for shift in (0, 15, 30):
        word = unpack('<H', data, offset)[0]
        offset += 2
        value |= (word & 32767) << shift
        if not word & 32768:
            return value, offset
    raise DwgError("Object length exceeds limit")


def string_stream(data, end, minimum=0):
    """Locate split UTF-16 stream. Length trailer uses *bits*, not byte offsets."""
    if not Bits(data, end - 1, end).read(1):
        return Bits(data, end - 1, end - 1), end - 1
    trailer = end - 17
    size = Bits(data, trailer, end - 1).u16()
    if size & 32768:
        trailer -= 16
        size = (size & 32767) | (Bits(data, trailer, trailer + 16).u16() << 15)
    start = trailer - size
    if start < minimum:
        raise DwgError("Invalid split string stream size")
    return Bits(data, start, trailer), start
