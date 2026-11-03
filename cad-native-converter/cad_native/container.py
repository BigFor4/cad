"""AC1032/R2004-family section container. No external DWG library or code."""

import binascii
import struct
import zlib
from .binary import DwgError, unpack


def decompress(data, limit=64 * 1024 * 1024):
    """Decode the DWG R2004 LZ bytecode with bounded overlapping backreferences."""
    # Opcode bytes are read inline; a backreference is copied as one slice, or
    # as its repeated period when it overlaps the bytes it produces.
    size = len(data)
    cursor = 0
    output = bytearray()

    def extended(cursor):
        total = 0
        while True:
            if cursor >= size:
                raise DwgError("Truncated compressed stream")
            value = data[cursor]
            cursor += 1
            total += value or 255
            if total > limit:
                raise DwgError("Compressed length exceeds resource limit")
            if value:
                return total, cursor

    run = True
    while True:
        if run:
            if cursor >= size:
                raise DwgError("Truncated compressed stream")
            token = data[cursor]
            if token < 16:
                cursor += 1
                if token:
                    count = token + 3
                else:
                    count, cursor = extended(cursor)
                    count += 18
                if cursor + count > size or len(output) + count > limit:
                    raise DwgError("Invalid literal length or decompression limit exceeded")
                output += data[cursor:cursor + count]
                cursor += count
        if cursor >= size:
            raise DwgError("Truncated compressed stream")
        token = data[cursor]
        cursor += 1
        if token == 0x11:
            return bytes(output)
        if token >= 0x40:
            if cursor >= size:
                raise DwgError("Truncated compressed stream")
            count = (token >> 4) - 1
            distance = ((token >> 2) & 3) + (data[cursor] << 2) + 1
            cursor += 1
            trailing = token & 3
        elif token >= 0x10:
            if token == 0x10:
                count, cursor = extended(cursor)
                count += 9
            elif token == 0x20:
                count, cursor = extended(cursor)
                count += 33
            else:
                count = token - 30 if token >= 0x21 else (token & 15) + 2
            if cursor + 2 > size:
                raise DwgError("Truncated compressed stream")
            low, high = data[cursor], data[cursor + 1]
            cursor += 2
            distance = (low >> 2) + (high << 6) + 1
            if token < 0x20:
                distance += 0x3FFF
            trailing = low & 3
        else:
            raise DwgError(f"Reserved compression opcode {token:#x}")
        current = len(output)
        if distance > current or current + count > limit:
            raise DwgError(f"Invalid backreference: distance={distance}, output={current}, count={count}")
        start = current - distance
        if count <= distance:
            output += output[start:start + count]
        else:
            period = output[start:]
            output += period * (count // distance) + period[:count % distance]
        if trailing:
            if cursor + trailing > size or len(output) + trailing > limit:
                raise DwgError("Invalid literal length or decompression limit exceeded")
            output += data[cursor:cursor + trailing]
            cursor += trailing
            run = False
        else:
            run = True


class Container:
    def __init__(self, data, max_section=64 * 1024 * 1024, max_total=128 * 1024 * 1024):
        self.data = data
        self.max_section = max_section
        self.max_total = max_total
        self.integrity = []
        self.version = data[:6].decode('ascii', errors='replace')
        if self.version not in ('AC1032', 'AC1024'):
            raise DwgError(f"UNSUPPORTED_DWG_VERSION: {self.version}; this container supports AC1024/AC1032")
        if len(data) < 256:
            raise DwgError("Truncated DWG file header")
        if unpack('<I', data, 0x18)[0] & 3:
            raise DwgError("Password-encrypted DWG is not supported")
        mask_seed = 1
        header = bytearray()
        for value in data[128:236]:
            mask_seed = (mask_seed * 214013 + 2531011) & 0xFFFFFFFF
            header.append(value ^ ((mask_seed >> 16) & 255))
        if not header.startswith(b'AcFssFcAJMB'):
            raise DwgError("Invalid decoded file header identifier")
        expected = unpack('<I', header, 104)[0]
        header[104:108] = b'\0' * 4
        self.check('file-header-crc32', binascii.crc32(header) & 0xFFFFFFFF, expected)
        self.header = header
        map_address = unpack('<Q', header, 84)[0] + 256
        page_map = self.system_page(map_address, 0x41630E3B)
        self.pages = {}
        cursor, address = 0, 256
        while cursor < len(page_map):
            page_id, size = unpack('<iI', page_map, cursor)
            cursor += 8
            # Allocated extent of the final system page can extend beyond EOF;
            # actual headers and stored payloads are bounds-checked when read.
            if size < 1 or address >= len(data):
                raise DwgError(f"Invalid physical page extent id={page_id}, offset={address}, size={size}")
            if page_id in self.pages:
                raise DwgError("Duplicate physical page ID")
            self.pages[page_id] = (address, size)
            address += size
            if page_id < 0:
                cursor += 16
                if cursor > len(page_map):
                    raise DwgError("Truncated gap record")
        section_map_id = unpack('<I', header, 92)[0]
        if section_map_id not in self.pages:
            raise DwgError("Missing data section map")
        info = self.system_page(self.pages[section_map_id][0], 0x4163003B)
        count = unpack('<I', info)[0]
        if count > 10000:
            raise DwgError("Section count exceeds limit")
        self.sections = {}
        cursor, total = 20, 0
        for _ in range(count):
            size, page_count, page_max, unknown, compressed, section_id, encrypted = unpack('<QIIIIII', info, cursor)
            name_bytes = info[cursor + 32:cursor + 96]
            if len(name_bytes) != 64:
                raise DwgError("Truncated section descriptor")
            name = name_bytes.split(b'\0', 1)[0].decode('ascii')
            cursor += 96
            total += size
            if size > max_section or total > max_total or page_count > 100000:
                raise DwgError("Section allocation exceeds resource budget")
            pages = []
            for _ in range(page_count):
                pid, stored_size, offset = unpack('<IIQ', info, cursor)
                cursor += 16
                pages.append({'pageId':pid, 'storedSize':stored_size, 'offset':offset})
            if name in self.sections:
                raise DwgError(f"Duplicate section name {name}")
            self.sections[name] = {'name':name,'size':size,'pageMax':page_max,'compressed':compressed,'encrypted':encrypted,'id':section_id,'pages':pages}
        self._cache = {}

    def check(self, context, actual, expected):
        if actual != expected:
            raise DwgError(f"CHECKSUM_MISMATCH: {context}: expected={expected:#x}, actual={actual:#x}")
        self.integrity.append(context)

    def system_page(self, address, page_type):
        kind, uncompressed, stored, compression, checksum = unpack('<IIIII', self.data, address)
        if kind != page_type or uncompressed > self.max_section:
            raise DwgError("Invalid system section header")
        payload = self.data[address + 20:address + 20 + stored]
        if len(payload) != stored:
            raise DwgError("Truncated system page")
        clear_header = struct.pack('<IIIII', kind, uncompressed, stored, compression, 0)
        actual = zlib.adler32(payload, zlib.adler32(clear_header, 0)) & 0xFFFFFFFF
        self.check(f'system-page-{address:#x}', actual, checksum)
        result = decompress(payload, self.max_section) if compression == 2 else payload
        if len(result) != uncompressed:
            raise DwgError(f"System page expanded to {len(result)}, expected {uncompressed}")
        return result

    def read(self, name):
        if name in self._cache:
            return self._cache[name]
        section = self.sections[name]
        if section['encrypted'] == 1:
            raise DwgError(f"Encrypted section not supported: {name}")
        output = bytearray(section['size'])
        spans = []
        for page in section['pages']:
            address, physical_size = self.pages[page['pageId']]
            mask = 0x4164536B ^ address
            fields = [word ^ mask for word in unpack('<8I', self.data, address)]
            kind, section_id, stored, page_size, offset_lo, offset_hi, header_sum, data_sum = fields
            offset = offset_lo | (offset_hi << 32)
            if kind != 0x4163043B or section_id != section['id'] or stored != page['storedSize'] or offset != page['offset']:
                raise DwgError(f"Data page does not match section map: {name}")
            if page_size != physical_size or 32 + stored > physical_size:
                raise DwgError(f"Invalid data page size: {name}")
            payload = self.data[address + 32:address + 32 + stored]
            self.check(f'{name}/page-{page["pageId"]}/data', zlib.adler32(payload, 0) & 0xFFFFFFFF, data_sum)
            fields[6] = 0
            self.check(f'{name}/page-{page["pageId"]}/header', zlib.adler32(struct.pack('<8I', *fields), data_sum) & 0xFFFFFFFF, header_sum)
            decoded = decompress(payload, section['pageMax']) if section['compressed'] == 2 else payload
            end = min(offset + len(decoded), section['size'])
            if offset > section['size'] or len(decoded) > section['pageMax']:
                raise DwgError(f"Invalid logical data page extent: {name}")
            if any(offset < old_end and old_start < end for old_start, old_end in spans):
                raise DwgError("Overlapping section pages")
            spans.append((offset, end))
            output[offset:end] = decoded[:end - offset]
        self._cache[name] = bytes(output)
        return self._cache[name]
