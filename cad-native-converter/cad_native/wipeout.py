"""Native IMAGE-derived WIPEOUT boundary display; no raster conversion."""
import math
from .binary import DwgError


def read(frame):
    r=frame.bits
    g={'kind':'WIPEOUT','classVersion':r.bl(),'insertion':r.point(),
       'uAxis':r.point(),'vAxis':r.point(),'imageSize':[r.double(),r.double()],
       'displayProperties':r.bs(),'clipping':bool(r.read(1)),
       'brightness':r.u8(),'contrast':r.u8(),'fade':r.u8(),'coordinateSpace':'WCS'}
    if frame.version!='AC1021':g['clipInside']=bool(r.read(1))
    kind=r.bs()
    if kind not in (1,2):raise DwgError('Invalid WIPEOUT boundary type')
    count=2 if kind==1 else r.bl()
    if not 2<=count<=100000:raise DwgError('Invalid WIPEOUT boundary size')
    points=[[r.double(),r.double()] for _ in range(count)]
    if kind==1:
        (x1,y1),(x2,y2)=points;points=[[x1,y1],[x2,y1],[x2,y2],[x1,y2]]
    if not all(math.isfinite(v) for p in points for v in p):raise DwgError('Invalid WIPEOUT coordinates')
    g['boundary']=points
    return g


def bind(objects):
    variables=[o for o in objects.values() if o['nativeType']=='WIPEOUTVARIABLES' and o.get('decodeStatus')=='decoded']
    frame=variables[0].get('frame') if len(variables)==1 else None
    for record in objects.values():
        g=record.get('geometry') or {}
        if g.get('kind')=='WIPEOUT':
            g['frameVisible']=frame in (1,2)
            g['frameSetting']=frame


def boundary(g):
    # Image clipping vertices address pixel centers; the insertion addresses
    # the lower-left image edge, half a pixel before the first center.
    return [[g['insertion'][i]+(x+.5)*g['uAxis'][i]+(y+.5)*g['vAxis'][i]
             for i in range(3)] for x,y in g['boundary']]
