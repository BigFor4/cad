"""Class catalogue, handle map and verified AC1032 object framing."""

from array import array
from collections import Counter
import sys
from .binary import Bits, CRC16_TABLE, DwgError, crc16, modular, modular_short, string_stream, unpack


FIXED_TYPES = {
    1:'TEXT', 2:'ATTRIB', 3:'ATTDEF', 4:'BLOCK', 5:'ENDBLK', 6:'SEQEND',
    7:'INSERT', 8:'MINSERT', 10:'VERTEX_2D',11:'VERTEX_3D',12:'VERTEX_MESH',13:'VERTEX_PFACE',14:'VERTEX_FACE',
    15:'POLYLINE_2D',16:'POLYLINE_3D',17:'ARC',18:'CIRCLE',19:'LINE',
    20:'DIMENSION_ORDINATE',21:'DIMENSION_LINEAR',22:'DIMENSION_ALIGNED',23:'DIMENSION_ANG3',24:'DIMENSION_ANG2',25:'DIMENSION_RADIUS',26:'DIMENSION_DIAMETER',
    27:'POINT',28:'3DFACE',29:'POLYLINE_PFACE',30:'POLYLINE_MESH',31:'SOLID',32:'TRACE',33:'SHAPE',34:'VIEWPORT',35:'ELLIPSE',36:'SPLINE',
    37:'REGION',38:'3DSOLID',39:'BODY',40:'RAY',41:'XLINE',42:'DICTIONARY',43:'OLEFRAME',44:'MTEXT',45:'LEADER',46:'TOLERANCE',47:'MLINE',
    48:'BLOCK_CONTROL',49:'BLOCK_HEADER',50:'LAYER_CONTROL',51:'LAYER',52:'STYLE_CONTROL',53:'STYLE',56:'LTYPE_CONTROL',57:'LTYPE',
    60:'VIEW_CONTROL',61:'VIEW',62:'UCS_CONTROL',63:'UCS',64:'VPORT_CONTROL',65:'VPORT',66:'APPID_CONTROL',67:'APPID',68:'DIMSTYLE_CONTROL',69:'DIMSTYLE',
    70:'VP_ENT_HDR_CONTROL',71:'VP_ENT_HDR',72:'GROUP',73:'MLINESTYLE',74:'OLE2FRAME',75:'DUMMY',76:'LONG_TRANSACTION',77:'LWPOLYLINE',78:'HATCH',79:'XRECORD',80:'ACDBPLACEHOLDER',81:'VBA_PROJECT',82:'LAYOUT',498:'ACAD_PROXY_ENTITY',499:'ACAD_PROXY_OBJECT'
}
ENTITY_TYPES = set(range(1,42)) | set(range(43,48)) | {74,77,78,498}
_CRC16_PAIRS = []


def checksum(data, seed=0xC0C1):
    """binary.crc16 two bytes per step: the 16-bit state is fully replaced."""
    if len(data) < 16 or sys.byteorder != 'little':
        return crc16(data, seed)
    if not _CRC16_PAIRS:
        t = CRC16_TABLE
        _CRC16_PAIRS.extend((t[lo] >> 8) ^ t[hi ^ (t[lo] & 255)] for hi in range(256) for lo in range(256))
    table, value, words = _CRC16_PAIRS, seed, array('H')
    words.frombytes(data[:len(data) & ~1])
    for word in words:
        value = table[value ^ word]
    if len(data) & 1:
        value = (value >> 8) ^ CRC16_TABLE[(value ^ data[-1]) & 255]
    return value


def classes(container):
    data = container.read('AcDb:Classes')
    base = 24 if container.version == 'AC1032' or (container.version!='AC1021' and container.data[11]>3) else 20
    bit_size = unpack('<I', data, base)[0]
    end = base * 8 + bit_size
    strings, string_start = string_stream(data, end, (base + 4) * 8)
    bits = Bits(data, (base + 4) * 8, string_start)
    maximum = bits.bs()
    if not 499 <= maximum <= 32767:
        raise DwgError("Invalid maximum class number")
    bits.u8(); bits.u8(); bits.read(1)
    result = {}
    for _ in range(maximum - 499):
        number, flags = bits.bs(), bits.bs()
        app, cpp, dxf = strings.tu(), strings.tu(), strings.tu()
        zombie, item = bits.read(1), bits.bs()
        count, version, maintenance = bits.bl(), bits.bs(), bits.bl()
        unknown1, unknown2 = bits.bl(), bits.bl()
        if number in result:
            raise DwgError("Duplicate class number")
        result[number] = {'number':number,'dxfName':dxf,'cppName':cpp,'application':app,'isEntity':item == 498,'proxyFlags':flags,'instanceCount':count,'zombie':bool(zombie)}
    return result


def handle_map(container):
    data = container.read('AcDb:Handles')
    cursor = 0
    result = {}
    while cursor < len(data):
        start = cursor
        size = unpack('>H', data, cursor)[0]
        if size < 2 or size > 2040 or start + size + 2 > len(data):
            raise DwgError("Invalid handle map block size")
        container.check(f'handle-map-{start}', checksum(data[start:start + size]), unpack('>H', data, start + size)[0])
        cursor += 2
        handle, offset = 0, 0
        while cursor < start + size:
            delta, cursor = modular(data, cursor, end=start + size)
            location, cursor = modular(data, cursor, signed=True, end=start + size)
            handle += delta
            offset += location
            if handle in result or handle < 1 or offset < 4:
                raise DwgError("Invalid or duplicate mapped handle")
            result[handle] = offset
        cursor = start + size + 2
        if size == 2:
            break
    return result


class ObjectFrame:
    def __init__(self, data, offset, expected_handle, catalogue, verify_crc=True, version='AC1032'):
        size, cursor = modular_short(data, offset)
        handle_bits=0
        if version!='AC1021':
            handle_bits, cursor = modular(data, cursor)
        end = cursor + size
        if size < 3 or end + 2 > len(data) or handle_bits > size * 8:
            raise DwgError("Invalid object framing")
        if verify_crc and checksum(memoryview(data)[offset:end]) != unpack('<H', data, end)[0]:
            raise DwgError(f"Object CRC mismatch: {expected_handle:X}")
        self.data = data[cursor:end]
        self.bits = Bits(self.data)
        self.version=version
        if version=='AC1021':
            self.type_code=self.bits.bs()
            self.handle_start=self.bits.u32()
        else:
            encoding = self.bits.read(2)
            self.type_code = self.bits.u8() + (496 if encoding == 1 else 0) if encoding < 2 else self.bits.u16()
            self.handle_start=size*8-handle_bits
        self.handle = self.bits.handle()
        if self.handle != expected_handle:
            raise DwgError(f"Mapped handle mismatch: {expected_handle:X} != {self.handle:X}")
        self.offset, self.size = offset, size
        self.class_info = catalogue.get(self.type_code)
        self.type = self.class_info['dxfName'] if self.class_info else FIXED_TYPES.get(self.type_code, f'TYPE_{self.type_code}')
        self.is_entity = self.class_info['isEntity'] if self.class_info else self.type_code in ENTITY_TYPES
        self.handles = Bits(self.data, self.handle_start)
        self.strings, self.geometry_end = string_stream(self.data, self.handle_start, self.bits.position)
        self.bits.end = self.geometry_end

    def reference(self):
        value = self.handles.handle(self.handle)
        return f'{value:X}' if value else None

    def metadata(self):
        return {'handle':f'{self.handle:X}','nativeType':self.type,'typeCode':self.type_code,'sourceOffset':self.offset,'sourceSize':self.size,'isEntity':self.is_entity}
