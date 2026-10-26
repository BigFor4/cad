"""Native analytic circular frames to smooth top-view cubic paths.
Affine axes preserve tilted/mirrored/nonuniform INSERT projections.
"""
import math
from .scene import circular_frame,bulge_frame,frame_point
from .geometry import IDENTITY,transform

def commands(entity,tolerance=1.):
    g=entity.get('geometry') or {};kind=g.get('kind');m=entity.get('matrix',IDENTITY)
    if kind=='SPLINE':
        degree=g.get('degree');points=g.get('controlPoints',[]);knots=g.get('knots',[])
        if degree not in (2,3) or len(points)!=degree+1 or len(knots)!=2*(degree+1) or len(set(knots))!=2 or any(abs(w-1)>1e-12 for w in g.get('weights',[])):return None
        p=[transform(m,v) for v in points]
        if degree==2:p=[p[0],[p[0][i]+2/3*(p[1][i]-p[0][i]) for i in range(3)],[p[2][i]+2/3*(p[1][i]-p[2][i]) for i in range(3)],p[2]]
        return [('M',[p[0]]),('C',p[1:])]+([('Z',[])] if g.get('closed') else [])
    if kind not in ('ARC','CIRCLE','ELLIPSE','LWPOLYLINE','POLYLINE_2D'):return None
    if g.get('constantWidth') or any(any(w) for w in g.get('widths',[])):return None
    if kind=='POLYLINE_2D' and (g.get('geometryAssemblyStatus')!='complete' or g.get('curveType') or g.get('flags',0)&6):return None
    frames=[]
    if kind in ('ARC','CIRCLE','ELLIPSE'):frames=[circular_frame(g,m)]
    else:
        vertices=g.get('vertices',[]);bulges=g.get('bulges',[])
        for i in range(len(vertices) if g.get('closed') else len(vertices)-1):
            a,b=vertices[i],vertices[(i+1)%len(vertices)];bulge=bulges[i] if i<len(bulges) else 0
            frames.append(bulge_frame(a,b,bulge,m) if bulge and math.dist(a[:2],b[:2])>1e-12 else [transform(m,a),transform(m,b)])
    result=[]
    for f in frames:
        if isinstance(f,list):
            if not result:result.append(('M',[f[0]]))
            result.append(('L',[f[1]]));continue
        radius=math.hypot(*f['axisX'])+math.hypot(*f['axisY'])
        step=min(math.pi/2,math.pi/2*(tolerance/max(radius*.001,1e-12))**(1/6))
        n=max(1,math.ceil(abs(f['sweep'])/step))
        if n>16384:raise ValueError('Curve export budget exceeded')
        if not result:result.append(('M',[frame_point(f,f['start'])]))
        for i in range(n):
            a=f['start']+f['sweep']*i/n;b=f['start']+f['sweep']*(i+1)/n;k=4/3*math.tan((b-a)/4)
            p,q=frame_point(f,a),frame_point(f,b)
            tangent=lambda t:[-math.sin(t)*f['axisX'][j]+math.cos(t)*f['axisY'][j] for j in range(3)]
            u,v=tangent(a),tangent(b)
            result.append(('C',[[p[j]+k*u[j] for j in range(3)],[q[j]-k*v[j] for j in range(3)],q]))
    if result and (g.get('closed') or kind=='CIRCLE' or kind=='ELLIPSE' and abs(frames[0]['sweep'])>=math.tau-1e-12):result.append(('Z',[]))
    return result or None
