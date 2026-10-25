"""Original R2007 bytecode/CRC implementation from the wire-format specification.

No decoder source or lookup table is imported from another project.
"""

from .binary import DwgError

MASK64 = (1 << 64)-1


def decode_seed(value):
    return sum(((value>>bit)&1)<<i for i,bit in enumerate((59,53,47,41,35,29,23,17,11,5)))


def literal_order(data):
    """Undo the protocol's small-block literal permutation (at most 32 bytes)."""
    n=len(data)
    if n==32:
        return data[24:]+data[16:24]+data[8:16]+data[:8]
    if n<=3:
        return data[::-1]
    if n in (4,8):
        return data
    if n==16:
        return data[8:]+data[:8]
    if n==17:
        return data[9:]+data[8:9]+data[:8]
    if n==18:
        return data[17:]+data[9:17]+data[1:9]+data[:1]
    if n==31:
        return data[30:]+data[26:30]+data[18:26]+data[10:18]+data[2:10]+data[:2][::-1]
    if n>=19:
        tail=data[16:]
        k=len(tail)
        if k<=8:
            # 19..24: rightmost 1/2/3/4/8 bytes, then 4 if present.
            if k in (5,6,7):
                tail=tail[4:][::-1]+tail[:4]
            elif k==3:
                tail=tail[::-1]
        elif k<=11:
            tail=tail[9:][::-1]+tail[1:9]+tail[:1]
        else:
            tail=tail[12:][::-1]+tail[8:12]+tail[:8]
        return tail+data[8:16]+data[:8]
    # 5..15: a prefix 8/4-byte block and protocol-specific edge bytes.
    if n%4 in (2,3):
        lead=n%4-1
        middle=data[1:n-lead]
        if len(middle)==12:
            middle=middle[8:]+middle[:8]
        return data[n-lead:][::-1]+middle+data[:1]
    if n%4==1:
        middle=data[:n-1]
        if len(middle)==12:
            middle=middle[8:]+middle[:8]
        return data[-1:]+middle
    return data[8:]+data[:8]


def decompress_r21(data, expected, limit=256*1024*1024):
    if not 0<=expected<=limit or not data:
        raise DwgError('Invalid R21 decompression size')
    position=0;output=bytearray()

    def byte():
        nonlocal position
        if position>=len(data):
            raise DwgError('Truncated R21 bytecode')
        value=data[position];position+=1
        return value

    def literal(n):
        nonlocal position
        if position+n>len(data) or len(output)+n>expected:
            raise DwgError('R21 literal exceeds stream bounds')
        end=position+n
        while end-position>=32:
            output.extend(literal_order(data[position:position+32]));position+=32
        if end>position:
            output.extend(literal_order(data[position:end]));position=end

    token=byte();length=0
    if token>>4==2:
        byte();byte();length=byte()&7
    while len(output)<expected:
        if not length:
            if token>=16:
                raise DwgError('Invalid R21 literal opcode')
            length=token+8
            if token==15:
                more=byte();length+=more
                if more==255:
                    while True:
                        more=byte() | (byte()<<8);length+=more
                        if more!=65535:break
                        if length>expected:raise DwgError('R21 literal expansion limit')
        literal(length)
        if len(output)==expected:
            break
        token=byte()
        while True:
            family=token>>4
            if family in (0,1):
                n=(token&15)+(19 if family==0 else 3)
                low=byte();carrier=byte()
                if family==0:
                    n+=(carrier>>3)&16
                    distance=((carrier&0x78)<<5)+low+1
                else:
                    distance=((carrier&0xF8)<<5)+low+1
            elif family==2:
                distance=byte() | (byte()<<8)
                n=token&7
                if token&8:
                    distance+=1;n+=byte()<<3;carrier=byte();n+=((carrier&0xF8)<<8)+256
                else:
                    carrier=byte();n+=carrier&0xF8
            else:
                n=family;low=token&15;carrier=byte()
                distance=((carrier&0xF8)<<1)+low+1
            if distance<1 or distance>len(output) or n<1 or len(output)+n>expected:
                raise DwgError(f'Invalid R21 match offset={distance}, count={n}, output={len(output)}')
            for _ in range(n):output.append(output[-distance])
            length=carrier&7
            if length or len(output)==expected:
                break
            token=byte()
            if token<16:
                break
            if token>>4==15:
                token&=15
        if len(output)==expected and length:
            raise DwgError('R21 trailing literal exceeds declared size')
    if len(output)!=expected:
        raise DwgError('R21 decompressed size mismatch')
    return bytes(output)


def seed64(seed,length,kind=1):
    value=((seed+length)*214013+2531011)&MASK64
    if kind==1:
        value|=(value*(214013<<32)+(2531011<<32))&MASK64
    else:
        value=(value*((1<<32)+214013)+length+2531011)&MASK64
    return (~value)&MASK64


def _table(poly,mirrored):
    table=[]
    for i in range(256):
        value=i if mirrored else i<<56
        for _ in range(8):
            value=(value>>1) ^ (poly if value&1 else 0) if mirrored else ((value<<1) ^ (poly if value&(1<<63) else 0))&MASK64
        table.append(value)
    return tuple(table)


NORMAL=_table(0x42F0E1EBA9EA3693,False)
MIRRORED=_table(0x95AC9329AC4BC9B5,True)


def crc64(data,seed,mirrored=True):
    """DWG CRC64 uses a byte permutation in addition to the CRC polynomial."""
    crc=seed
    for start in range(0,len(data),8):
        block=data[start:start+8]
        if len(block)==8:
            block=block[6:8]+block[4:6]+block[2:4]+block[:2]
        elif len(block)>=4:
            block=block[2:4]+block[:2]+block[4:]
        for byte in block:
            if mirrored:
                crc=MIRRORED[(crc^byte)&255]^(crc>>8)
            else:
                crc=NORMAL[(byte^(crc>>56))&255]^((crc<<8)&MASK64)
    return crc if mirrored else (~crc)&MASK64


def rs_data(data,blocks,k,interleaved=True):
    """Extract systematic RS data; correction of damaged codewords is not implemented.

    Consumers must verify the DWG CRC before trusting the extracted payload.
    """
    if blocks<1 or blocks*255>len(data):
        raise DwgError('Truncated Reed-Solomon codewords')
    if interleaved:
        return b''.join(data[lane:blocks*k:blocks] for lane in range(blocks))
    return data[:blocks*k]
