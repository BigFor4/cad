"""Bounded native hatch boundary/pattern field reader."""

from .binary import DwgError


def hatch(frame,count):
    r,s=frame.bits,frame.strings
    g={'kind':'HATCH','coordinateSpace':'OCS','gradient':bool(r.bl()),'gradientReserved':r.bl(),'gradientAngle':r.bd(),'gradientShift':r.bd(),'singleGradientColor':r.bl(),'gradientTint':r.bd()}
    g['gradientColors']=[{'position':r.bd(),'aci':r.bs(),'rgb':r.bl(),'flags':r.u8()} for _ in range(count(r.bl()))]
    g['gradientName']=s.tu()
    g.update(elevation=r.bd(),normal=r.point(),name=s.tu(),solid=bool(r.read(1)),associative=bool(r.read(1)))
    paths=[]
    for _ in range(count(r.bl())):
        flags=r.bl();path={'flags':flags}
        if flags&2:
            has_bulges=r.read(1);path.update(kind='polyline',closed=bool(r.read(1)))
            vertices,bulges=[],[]
            for _ in range(count(r.bl())):
                vertices.append([r.double(),r.double(),g['elevation']]);bulges.append(r.bd() if has_bulges else 0.)
            path.update(vertices=vertices,bulges=bulges)
        else:
            segments=[];path.update(kind='edges',segments=segments)
            for _ in range(count(r.bl())):
                kind=r.u8()
                if kind==1:
                    segment={'kind':'LINE','start':[r.double(),r.double()],'end':[r.double(),r.double()]}
                elif kind in (2,3):
                    segment={'kind':'ARC' if kind==2 else 'ELLIPSE','center':[r.double(),r.double()]}
                    if kind==2:segment['radius']=r.bd()
                    else:segment.update(majorAxis=[r.double(),r.double()],ratio=r.bd())
                    segment.update(startAngle=r.bd(),endAngle=r.bd(),ccw=bool(r.read(1)))
                elif kind==4:
                    degree=r.bl();rational=r.read(1);periodic=r.read(1);nk,nc=count(r.bl()),count(r.bl())
                    knots=[r.bd() for _ in range(nk)];controls=[];weights=[]
                    for _ in range(nc):
                        controls.append([r.double(),r.double()]);weights.append(r.bd() if rational else 1.)
                    segment={'kind':'SPLINE','degree':degree,'rational':bool(rational),'periodic':bool(periodic),'knots':knots,'controlPoints':controls,'weights':weights}
                    if frame.version!='AC1021':
                        fits=count(r.bl());segment['fitPoints']=[[r.double(),r.double()] for _ in range(fits)]
                        if fits:
                            segment.update(startTangent=[r.double(),r.double()],endTangent=[r.double(),r.double()])
                else:
                    raise DwgError(f'Unsupported hatch edge code {kind}')
                segments.append(segment)
        path['boundaryHandles']=[frame.reference() for _ in range(count(r.bl()))]
        paths.append(path)
    g.update(paths=paths,hatchStyle=r.bs(),patternType=r.bs())
    if not g['solid']:
        g.update(patternAngle=r.bd(),patternScale=r.bd(),doubleHatch=bool(r.read(1)))
        lines=[]
        for _ in range(count(r.bs(),32767)):
            lines.append({'angle':r.bd(),'base':[r.bd(),r.bd()],'offset':[r.bd(),r.bd()],'dashes':[r.bd() for _ in range(count(r.bs(),32767))]})
        g['patternLines']=lines
    if any(p['flags']&4 for p in paths):g['pixelSize']=r.bd()
    g['seedPoints']=[[r.double(),r.double()] for _ in range(count(r.bl()))]
    return g
