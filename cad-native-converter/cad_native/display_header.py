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
    result={'status':'display-prefix-only','linetypeScale':scale,'polylineGeneration':bool(flags[2]),
            'paperSpaceLinetypeScale':bool(flags[7]),'modelSpace':bool(flags[16])}
    if 0<=fields[4]<=4 and 0<=fields[5]<=8:
        # LUNITS/LUPREC/AUNITS/AUPREC: how AutoCAD formats coordinates and angles; no geometry depends on them.
        result['numberFormat']={'linearUnits':fields[2],'linearPrecision':fields[3],'angularUnits':fields[4],'angularPrecision':fields[5]}
    if container.version in ('AC1021','AC1024','AC1027','AC1032'):
        try:
            units=insertion_units(r,container.version)
        except DwgError:
            units=None
        if units is not None:result['insertUnits']=units
    return result


def insertion_units(r,version):
    """INSUNITS from the R2007+ data stream (strings and handles live in their own streams).

    Every field between LTSCALE and INSUNITS is consumed in the documented order; a value
    outside its documented range on either side of INSUNITS rejects the whole decode.
    """
    def skip(reader,count):
        for _ in range(count):reader()
    def cmc():r.bs();r.bl();r.u8()
    skip(r.bd,20)                       # TEXTSIZE .. CELTSCALE
    skip(r.bl,11)                       # TDCREATE .. TDUSRTIMER
    cmc();r.handle()                    # CECOLOR, HANDSEED
    r.bd()                              # PSVPSCALE
    for _ in range(2):                  # paper space, then model space
        skip(r.point,3);r.raw(32);r.bd();skip(r.point,3);r.bs();skip(r.point,6)
    skip(r.bd,11);r.bs();cmc()          # DIMSCALE .. DIMJOGANG, DIMTFILL, DIMTFILLCLR
    skip(lambda:r.read(1),6);skip(r.bs,4);skip(r.bd,9)
    r.read(1);r.bs();skip(lambda:r.read(1),4);skip(cmc,3)
    skip(r.bs,11);skip(lambda:r.read(1),2);skip(r.bs,4);r.read(1);r.bs()
    r.read(1)                           # DIMFXLON
    if version!='AC1021':r.read(1);r.bd();r.bd()  # DIMTXTDIRECTION, DIMALTMZF, DIMMZF (R2010+)
    skip(r.bs,2)                        # DIMLWD, DIMLWE
    stack=[r.bs(),r.bs()]               # TSTACKALIGN, TSTACKSIZE
    r.bl()                              # FLAGS
    units,plot_style=r.bs(),r.bs()      # INSUNITS, CEPSNTYPE
    if not 0<=units<=24 or not 0<=plot_style<=3 or not 0<=stack[0]<=2 or not 0<stack[1]<=127:
        return None
    return units
