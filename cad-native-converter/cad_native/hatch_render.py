"""Original bounded scan conversion of decoded hatch boundaries and patterns."""
import math
from .binary import DwgError
from .geometry import IDENTITY, transform

LIMIT = 100000


def boundaries(g, tolerance):
    from .scene import bulge_frame, frame_path, circular_frame
    rings = []
    for path in g['paths']:
        ring = []
        if path['kind'] == 'polyline':
            vertices = path['vertices']
            for i, a in enumerate(vertices):
                b = vertices[(i+1) % len(vertices)]
                bulge = path.get('bulges', [])[i] if i < len(path.get('bulges', [])) else 0.
                part = frame_path(bulge_frame(a, b, bulge, IDENTITY), tolerance) if bulge else [a,b]
                ring.extend(part[:-1])
        else:
            for edge in path['segments']:
                kind = edge['kind']
                if kind == 'LINE':
                    part = [[*edge['start'], g['elevation']], [*edge['end'], g['elevation']]]
                elif kind in ('ARC', 'ELLIPSE'):
                    start, end = edge['startAngle'], edge['endAngle']
                    sweep = (end-start) % (2*math.pi) if edge['ccw'] else -((start-end) % (2*math.pi))
                    full = abs(end-start) >= 2*math.pi-1e-10
                    if full: sweep = 2*math.pi if edge['ccw'] else -2*math.pi
                    center = [*edge['center'], g['elevation']]
                    if kind == 'ARC':
                        x, y = [edge['radius'],0,0], [0,edge['radius'],0]
                    else:
                        x = [*edge['majorAxis'],0]
                        y = [-x[1]*edge['ratio'], x[0]*edge['ratio'],0]
                    part = frame_path({'center':center,'axisX':x,'axisY':y,'start':start,'sweep':sweep}, tolerance)
                else:
                    raise DwgError('HATCH_BOUNDARY_UNSUPPORTED: '+kind)
                if ring and math.dist(ring[-1],part[0]) > max(1e-7,tolerance*1e-5):
                    raise DwgError('HATCH_BOUNDARY_DISCONNECTED')
                ring.extend(part if not ring else part[1:])
        if len(ring) > 2:
            if math.dist(ring[0],ring[-1]) < 1e-8: ring.pop()
            rings.append((path.get('flags',0),ring))
    style = g.get('hatchStyle',0)
    if style in (1,2):
        selected = [(flags,ring) for flags,ring in rings if flags & (1 if style==2 else 17)]
        if selected: rings = selected
    return [ring for _,ring in rings]


def intervals(rings, base, direction):
    """Even/odd intervals along an infinite line; half-open edge intersections."""
    normal = [-direction[1], direction[0]]
    cuts = []
    for ring in rings:
        for i,a in enumerate(ring):
            b=ring[(i+1)%len(ring)]
            ay=sum((a[j]-base[j])*normal[j] for j in range(2))
            by=sum((b[j]-base[j])*normal[j] for j in range(2))
            if (ay <= 0 < by) or (by <= 0 < ay):
                u=ay/(ay-by)
                cuts.append(sum((a[j]+u*(b[j]-a[j])-base[j])*direction[j] for j in range(2)))
    cuts.sort()
    return [(cuts[i],cuts[i+1]) for i in range(0,len(cuts)-1,2) if cuts[i+1]-cuts[i]>1e-9]


def render(g, matrix, tolerance, limit=LIMIT):
    if g.get('gradient'): raise DwgError('HATCH_GRADIENT_UNSUPPORTED')
    rings=boundaries(g,tolerance)
    paths, fills = [], []
    if not rings: return paths,fills
    elevation=g.get('elevation',0.)
    def world(x,y): return transform(matrix,[x,y,elevation])
    if g['solid']:
        # Horizontal trapezoids preserve concavity and holes without a triangle fan.
        levels=sorted({p[1] for ring in rings for p in ring})
        for bottom,top in zip(levels,levels[1:]):
            if top-bottom<1e-10:continue
            middle=(bottom+top)/2; edges=[]
            for ring in rings:
                for i,a in enumerate(ring):
                    b=ring[(i+1)%len(ring)]
                    if min(a[1],b[1])<middle<max(a[1],b[1]):
                        def at(y):return a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1])
                        edges.append((at(middle),at(bottom),at(top)))
            edges.sort()
            for i in range(0,len(edges)-1,2):
                left,right=edges[i:i+2]
                fills.append([world(left[1],bottom),world(right[1],bottom),world(right[2],top),world(left[2],top)])
            if len(fills)>limit:raise DwgError('HATCH_OUTPUT_LIMIT')
        return paths,fills
    # Native patternLines already carry the evaluated angle/base/offset/scale.
    for pattern in g.get('patternLines',[]):
        angle=pattern['angle'];direction=[math.cos(angle),math.sin(angle)];normal=[-direction[1],direction[0]]
        base,offset=pattern['base'],pattern['offset']
        step=sum(offset[j]*normal[j] for j in range(2))
        if abs(step)<1e-10:raise DwgError('HATCH_DEGENERATE_PATTERN')
        projections=[sum((p[j]-base[j])*normal[j] for j in range(2))/step for ring in rings for p in ring]
        first,last=math.floor(min(projections))-1,math.ceil(max(projections))+1
        if last-first>LIMIT:raise DwgError('HATCH_OUTPUT_LIMIT')
        dashes=pattern.get('dashes',[]);period=sum(abs(v) for v in dashes)
        for k in range(first,last+1):
            origin=[base[j]+k*offset[j] for j in range(2)]
            for start,end in intervals(rings,origin,direction):
                pieces=[(start,end)]
                if period>1e-10:
                    pieces=[]
                    a,b=math.floor(start/period),math.floor(end/period)
                    if (b-a+1)*len(dashes)>LIMIT:raise DwgError('HATCH_OUTPUT_LIMIT')
                    for cycle in range(a,b+1):
                        cursor=cycle*period
                        for dash in dashes:
                            stop=cursor+abs(dash)
                            if dash>0 and min(end,stop)>max(start,cursor):pieces.append((max(start,cursor),min(end,stop)))
                            # A 0-length dash is a pattern dot: a zero-length stroke plots as a round dot.
                            elif dash==0 and start<=cursor<=end:pieces.append((cursor,cursor))
                            cursor=stop
                for a,b in pieces:
                    paths.append([world(origin[0]+a*direction[0],origin[1]+a*direction[1]),world(origin[0]+b*direction[0],origin[1]+b*direction[1])])
                if len(paths)>LIMIT:raise DwgError('HATCH_OUTPUT_LIMIT')
    return paths,fills
