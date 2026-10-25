"""Original whitelist reader for cached MULTILEADER display commands.

This recovers display-only primitives, never native edit/write semantics.
"""
import math
import struct
from .binary import DwgError


def read(data):
    if len(data)<8:raise DwgError('PROXY_DISPLAY_TRUNCATED')
    total,count=struct.unpack_from('<II',data)
    if total!=len(data) or count>100000:raise DwgError('PROXY_DISPLAY_HEADER_INVALID')
    cursor=8;parts=[];style={};markers=[]
    for _ in range(count):
        if cursor+8>len(data):raise DwgError('PROXY_DISPLAY_TRUNCATED')
        size,kind=struct.unpack_from('<II',data,cursor)
        if size<8 or cursor+size>len(data):raise DwgError('PROXY_DISPLAY_CHUNK_INVALID')
        raw=data[cursor+8:cursor+size];cursor+=size
        if kind in (6,7):
            if len(raw)<4:raise DwgError('PROXY_DISPLAY_TRUNCATED')
            n=struct.unpack_from('<I',raw)[0]
            if not 2<=n<=10000 or len(raw)!=4+n*24:raise DwgError('PROXY_DISPLAY_POINTS_INVALID')
            points=[list(struct.unpack_from('<ddd',raw,4+i*24)) for i in range(n)]
            if not all(math.isfinite(v) for p in points for v in p):raise DwgError('PROXY_DISPLAY_NONFINITE')
            if kind==6:
                geometry={'kind':'LWPOLYLINE','vertices':points,'closed':False,'bulges':[],'coordinateSpace':'WCS'}
            else:
                if n<3 or max(p[2] for p in points)-min(p[2] for p in points)>1e-8:raise DwgError('PROXY_DISPLAY_POLYGON_UNSUPPORTED')
                turns=[(points[(i+1)%n][0]-points[i][0])*(points[(i+2)%n][1]-points[(i+1)%n][1])-(points[(i+1)%n][1]-points[i][1])*(points[(i+2)%n][0]-points[(i+1)%n][0]) for i in range(n)]
                if any(v>1e-8 for v in turns) and any(v<-1e-8 for v in turns):raise DwgError('PROXY_DISPLAY_CONCAVE_UNSUPPORTED')
                geometry={'kind':'MESH','vertices':points,'indices':[j for i in range(1,n-1) for j in (0,i,i+1)],'coordinateSpace':'WCS'}
            parts.append({'geometry':geometry,'style':dict(style)})
        elif kind==22 and len(raw)==4:
            value=struct.unpack('<I',raw)[0];method=value>>24
            style={'rgb':value&0xffffff} if method==194 else {}
        elif kind==14 and len(raw)==4:
            style={'aci':struct.unpack('<I',raw)[0]}
        elif kind in (16,18,19,20,23,24,25,26,51):
            # Trait directives retained as diagnostics; source entity owns layer/style.
            markers.append(kind)
        else:
            raise DwgError('PROXY_DISPLAY_COMMAND_UNSUPPORTED: '+str(kind))
    if cursor!=len(data):raise DwgError('PROXY_DISPLAY_TRAILING_BYTES')
    return {'parts':parts,'status':'cached-display-only','directives':sorted(set(markers))}
