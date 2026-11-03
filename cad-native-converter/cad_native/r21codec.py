"""Original R2007 bytecode/CRC implementation from the wire-format specification.

No decoder source or lookup table is imported from another project.
"""

from array import array
import sys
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
    # Opcode reads are inlined and matches are copied as slices; a short
    # distance repeats its period exactly like the byte-at-a-time LZ copy.
    size=len(data);output=bytearray();token=data[0];position=1;length=0
    if token>>4==2:
        if position+3>size:raise DwgError('Truncated R21 bytecode')
        length=data[position+2]&7;position+=3
    while len(output)<expected:
        if not length:
            if token>=16:
                raise DwgError('Invalid R21 literal opcode')
            length=token+8
            if token==15:
                if position>=size:raise DwgError('Truncated R21 bytecode')
                more=data[position];position+=1;length+=more
                if more==255:
                    while True:
                        if position+2>size:raise DwgError('Truncated R21 bytecode')
                        more=data[position]|(data[position+1]<<8);position+=2;length+=more
                        if more!=65535:break
                        if length>expected:raise DwgError('R21 literal expansion limit')
        end=position+length
        if end>size or len(output)+length>expected:
            raise DwgError('R21 literal exceeds stream bounds')
        while end-position>=32:
            output+=literal_order(data[position:position+32]);position+=32
        if end>position:
            output+=literal_order(data[position:end]);position=end
        if len(output)==expected:
            break
        if position>=size:raise DwgError('Truncated R21 bytecode')
        token=data[position];position+=1
        while True:
            family=token>>4
            if family<2:
                if position+2>size:raise DwgError('Truncated R21 bytecode')
                low=data[position];carrier=data[position+1];position+=2
                if family==0:
                    n=(token&15)+19+((carrier>>3)&16)
                    distance=((carrier&0x78)<<5)+low+1
                else:
                    n=(token&15)+3
                    distance=((carrier&0xF8)<<5)+low+1
            elif family==2:
                if token&8:
                    if position+4>size:raise DwgError('Truncated R21 bytecode')
                    carrier=data[position+3]
                    distance=(data[position]|(data[position+1]<<8))+1
                    n=(token&7)+(data[position+2]<<3)+((carrier&0xF8)<<8)+256;position+=4
                else:
                    if position+3>size:raise DwgError('Truncated R21 bytecode')
                    carrier=data[position+2]
                    distance=data[position]|(data[position+1]<<8)
                    n=(token&7)+(carrier&0xF8);position+=3
            else:
                if position>=size:raise DwgError('Truncated R21 bytecode')
                carrier=data[position];position+=1
                n=family;distance=((carrier&0xF8)<<1)+(token&15)+1
            current=len(output)
            if distance<1 or distance>current or n<1 or current+n>expected:
                raise DwgError(f'Invalid R21 match offset={distance}, count={n}, output={current}')
            start=current-distance
            if n<=distance:output+=output[start:start+n]
            else:
                period=output[start:];output+=period*(n//distance)+period[:n%distance]
            length=carrier&7
            if length or current+n==expected:
                break
            if position>=size:raise DwgError('Truncated R21 bytecode')
            token=data[position];position+=1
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


_MIRRORED_PAIRS=None


def _mirrored_pairs():
    """State after two zero bytes for every 16-bit state; CRC64 is linear."""
    global _MIRRORED_PAIRS
    if _MIRRORED_PAIRS is None:
        t=MIRRORED
        _MIRRORED_PAIRS=[t[(t[lo]^hi)&255]^((t[lo]^hi)>>8) for hi in range(256) for lo in range(256)]
    return _MIRRORED_PAIRS


def crc64(data,seed,mirrored=True):
    """DWG CRC64 uses a byte permutation in addition to the CRC polynomial."""
    crc=seed
    if mirrored and len(data)>=4096 and sys.byteorder=='little':
        # Same CRC, two bytes per step: complete 8-byte blocks are permuted as
        # little-endian words 3,2,1,0; the short tail keeps the generic path.
        complete=len(data)//8*8
        words=array('H');words.frombytes(data[:complete])
        permuted=array('H',words)
        for target,source in enumerate((3,2,1,0)):permuted[target::4]=words[source::4]
        table=_mirrored_pairs()
        for word in permuted:crc=table[(crc^word)&65535]^(crc>>16)
        data=data[complete:]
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
