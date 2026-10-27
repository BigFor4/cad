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


class Bits:
    def __init__(self, data, position=0, end=None):
        self.data = data
        self.position = position
        self.end = len(data) * 8 if end is None else end
        if not 0 <= position <= self.end <= len(data) * 8:
            raise DwgError("Invalid bit stream bounds")

    def read(self, count):
        if count < 0 or self.position + count > self.end:
            raise DwgError(f"Bit read outside stream at {self.position}, length {count}, end {self.end}")
        result = 0
        while count:
            byte, bit = divmod(self.position, 8)
            take = min(count, 8 - bit)
            result = (result << take) | ((self.data[byte] >> (8 - bit - take)) & ((1 << take) - 1))
            self.position += take
            count -= take
        return result

    def raw(self, count):
        # A native double/string is a contiguous bit span, even when it starts
        # between bytes. Read it in one bounded operation rather than calling
        # the Python bit reader once for every byte of every entity.
        end = self.position + count * 8
        if count < 0 or end > self.end:
            raise DwgError(f"Bit read outside stream at {self.position}, length {count * 8}, end {self.end}")
        if not count:return b''
        first, shift = divmod(self.position, 8)
        if not shift:
            result = self.data[first:first + count]
        else:
            value = int.from_bytes(self.data[first:first + count + 1], 'big')
            result = ((value >> (8 - shift)) & ((1 << (count * 8)) - 1)).to_bytes(count, 'big')
        self.position = end
        return result

    def u8(self):
        return self.read(8)

    def u16(self):
        return int.from_bytes(self.raw(2), 'little')

    def u32(self):
        return int.from_bytes(self.raw(4), 'little')

    def double(self):
        value = struct.unpack('<d', self.raw(8))[0]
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
