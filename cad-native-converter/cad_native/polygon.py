"""Original ear clipping for simple planar polygons and nested holes."""
import math
from .binary import DwgError


def area(points):return sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(points,points[1:]+points[:1]))/2
def turn(a,b,c):return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
def inside(point,ring):
    x,y=point[:2];result=False
    for a,b in zip(ring,ring[1:]+ring[:1]):
        if (a[1]>y)!=(b[1]>y) and x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]:result=not result
    return result


def ear_clip(points):
    if area(points)<0:points=list(reversed(points))
    nodes=list(range(len(points)));triangles=[];budget=len(nodes)*len(nodes)
    if len(nodes)>20000:raise DwgError('POLYGON_VERTEX_LIMIT')
    while len(nodes)>3:
        found=False
        for index,b in enumerate(nodes):
            a,c=nodes[index-1],nodes[(index+1)%len(nodes)];A,B,C=points[a],points[b],points[c]
            if turn(A,B,C)<=1e-12:continue
            blocked=False
            for p in nodes:
                budget-=1
                if budget<0:raise DwgError('POLYGON_TRIANGULATION_LIMIT')
                P=points[p]
                if P in (A,B,C):continue
                if turn(A,B,P)>1e-12 and turn(B,C,P)>1e-12 and turn(C,A,P)>1e-12:blocked=True;break
            if blocked:continue
            triangles.append([A,B,C]);nodes.pop(index);found=True;break
        if not found:
            # Collinear vertices are harmless; never invent a fan for other cases.
            removable=next((i for i,b in enumerate(nodes) if abs(turn(points[nodes[i-1]],points[b],points[nodes[(i+1)%len(nodes)]]))<1e-12),None)
            if removable is None:raise DwgError('POLYGON_NOT_SIMPLE')
            nodes.pop(removable)
    if len(nodes)==3 and abs(turn(*[points[i] for i in nodes]))>1e-12:triangles.append([points[i] for i in nodes])
    expected=abs(area(points));actual=sum(abs(area(t)) for t in triangles)
    if not math.isclose(actual,expected,rel_tol=1e-7,abs_tol=1e-7):raise DwgError('POLYGON_AREA_MISMATCH')
    return triangles


def bridge(outer,hole):
    if area(outer)<0:outer=list(reversed(outer))
    if area(hole)>0:hole=list(reversed(hole))
    index=max(range(len(hole)),key=lambda i:(hole[i][0],-hole[i][1]));H=hole[index]
    hits=[]
    for i,A in enumerate(outer):
        B=outer[(i+1)%len(outer)]
        if (A[1]>H[1])!=(B[1]>H[1]):
            x=A[0]+(H[1]-A[1])*(B[0]-A[0])/(B[1]-A[1])
            if x>=H[0]:hits.append((x,i))
    if not hits:raise DwgError('POLYGON_HOLE_BRIDGE_MISSING')
    x,edge=min(hits);Q=[x,H[1],H[2]]
    if math.dist(Q,outer[edge])<1e-10:q=edge;Q=outer[q]
    elif math.dist(Q,outer[(edge+1)%len(outer)])<1e-10:q=(edge+1)%len(outer);Q=outer[q]
    else:q=edge+1;outer=[*outer[:q],Q,*outer[q:]]
    cycle=hole[index:]+hole[:index]
    return outer[:q+1]+cycle+[H,Q]+outer[q+1:]


def triangulate(rings,rule='evenodd'):
    rings=[[p for i,p in enumerate(ring) if i==0 or p!=ring[i-1]] for ring in rings]
    rings=[ring[:-1] if ring and ring[0]==ring[-1] else ring for ring in rings]
    rings=[ring for ring in rings if len(ring)>2 and abs(area(ring))>1e-12]
    if len(rings)>10000:raise DwgError('POLYGON_RING_LIMIT')
    sizes=[abs(area(ring)) for ring in rings];parents={}
    for i,ring in enumerate(rings):
        containers=[j for j,other in enumerate(rings) if sizes[j]>sizes[i] and inside(ring[0],other)]
        parents[i]=min(containers,key=lambda j:sizes[j]) if containers else None
    def depth(i):
        d=0
        while parents[i] is not None:i=parents[i];d+=1
        return d
    roles={}
    for i,ring in enumerate(rings):
        winding=0;parent=parents[i]
        while parent is not None:winding+=1 if area(rings[parent])>0 else -1;parent=parents[parent]
        outside=bool(depth(i)%2) if rule=='evenodd' else winding!=0
        inside_fill=not outside if rule=='evenodd' else winding+(1 if area(ring)>0 else -1)!=0
        roles[i]='outer' if not outside and inside_fill else 'hole' if outside and not inside_fill else None
    def outer_parent(i):
        i=parents[i]
        while i is not None and roles[i]!='outer':i=parents[i]
        return i
    result=[]
    for i,ring in enumerate(rings):
        if roles[i]!='outer':continue
        holes=[rings[j] for j in range(len(rings)) if roles[j]=='hole' and outer_parent(j)==i]
        expected=sizes[i]-sum(abs(area(hole)) for hole in holes)
        for hole in sorted(holes,key=lambda h:max(p[0] for p in h),reverse=True):ring=bridge(ring,hole)
        triangles=ear_clip(ring)
        if not math.isclose(sum(abs(area(t)) for t in triangles),expected,rel_tol=1e-7,abs_tol=1e-7):raise DwgError('POLYGON_ISLAND_AREA_MISMATCH')
        result.extend(triangles)
    return result
