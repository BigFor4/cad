"""Read only the documented display-variable prefix; never infer units or scales."""
from .binary import Bits, DwgError, unpack


def read(container):
    data=container.read('AcDb:Header')
    if data[:16] != bytes.fromhex('cf7b1f23fdde38a95f7c68b84e6d335f'):
        raise DwgError('HEADER_SENTINEL_INVALID')
    base=24 if container.version=='AC1032' or (container.version!='AC1021' and container.data[11]>3) else 20
    end=base*8+unpack('<I',data,base)[0]
    r=Bits(data,(base+4)*8,end)
    if container.version=='AC1032':r.bll()  # REQUIREDVERSIONS (R2013+).
    for _ in range(4):r.bd()
    # R2007+ TV fields live in the separate string stream, not the data stream.
    for _ in range(2):r.bl()
    flags=[r.read(1) for _ in range(21)]
    fields=[r.bs() for _ in range(8)]
    for _ in range(3):r.bl()
    for _ in range(19):r.bs()
    scale=r.bd()
    if not 0<scale<1e12 or not 1<=fields[2]<=5 or not 0<=fields[3]<=8:
        raise DwgError('HEADER_DISPLAY_PREFIX_INVALID')
    return {'status':'display-prefix-only','linetypeScale':scale,'polylineGeneration':bool(flags[2]),
            'paperSpaceLinetypeScale':bool(flags[7]),'modelSpace':bool(flags[16])}
