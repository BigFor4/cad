"""Original rational B-spline evaluation and bounded adaptive display sampling."""
import bisect,math
from .binary import DwgError
from .geometry import transform

def evaluator(g,matrix):
    degree=g.get('degree',0);points=g.get('controlPoints',[]);knots=g.get('knots',[]);weights=g.get('weights',[1.]*len(points))
    if not 1<=degree<=8 or not degree<len(points)<=100000 or len(knots)!=len(points)+degree+1 or len(weights)!=len(points):raise DwgError('SPLINE_CONTROL_PROFILE_UNSUPPORTED')
    if any(not math.isfinite(v) for p in points for v in p) or any(not math.isfinite(v) for v in knots+weights) or any(w<=0 for w in weights) or any(a>b for a,b in zip(knots,knots[1:])):raise DwgError('SPLINE_CONTROL_DATA_INVALID')
    lo,hi=knots[degree],knots[len(points)]
    if not lo<hi:raise DwgError('SPLINE_EMPTY_DOMAIN')
    from collections import Counter
    if any(count>degree for value,count in Counter(knots).items() if lo<value<hi):raise DwgError('SPLINE_DISCONTINUOUS_PROFILE_UNSUPPORTED')
    homogeneous=[[p[j]*w for j in range(3)]+[w] for p,w in zip(points,weights)]
    def de_boor(controls,u,p,t):
        span=max(p,min(len(controls)-1,bisect.bisect_right(u,t)-1));d=[list(controls[span-p+j]) for j in range(p+1)]
        for r in range(1,p+1):
            for j in range(p,r-1,-1):
                k=span-p+j;denominator=u[k+p-r+1]-u[k];a=(t-u[k])/denominator if denominator else 0.
                d[j]=[(1-a)*x+a*y for x,y in zip(d[j-1],d[j])]
        return d[p]
    derivatives=[]
    for i in range(len(homogeneous)-1):
        denominator=knots[i+degree+1]-knots[i+1]
        derivatives.append([(b-a)*degree/denominator if denominator else 0. for a,b in zip(homogeneous[i],homogeneous[i+1])])
    def point(t):
        h=de_boor(homogeneous,knots,degree,t)
        if abs(h[3])<1e-15:raise DwgError('SPLINE_WEIGHT_SINGULAR')
        return transform(matrix,[v/h[3] for v in h[:3]])
    def speed(t):
        h=de_boor(homogeneous,knots,degree,t);d=de_boor(derivatives,knots[1:-1],degree-1,t)
        return math.hypot(*transform(matrix,[(d[i]*h[3]-h[i]*d[3])/h[3]**2 for i in range(3)],vector=True))
    spans=sorted(set([lo,*[k for k in knots if lo<k<hi],hi]))
    return point,speed,spans,degree

def sample(g,matrix,tolerance):
    point,speed,spans,degree=evaluator(g,matrix);path=[point(spans[0])];max_error=0.
    def visit(a,b,pa,pb,depth):
        nonlocal max_error
        middle=(a+b)/2;pm=point(middle);axis=[pb[i]-pa[i] for i in range(3)];size=sum(v*v for v in axis)
        error=0.
        for t in (.25,.5,.75):
            p=pm if t==.5 else point(a+(b-a)*t);s=max(0.,min(1.,sum((p[i]-pa[i])*axis[i] for i in range(3))/size)) if size else 0.
            error=max(error,math.dist(p,[pa[i]+s*axis[i] for i in range(3)]))
        if error>tolerance:
            if depth==0:raise DwgError('SPLINE_TESSELLATION_BUDGET')
            visit(a,middle,pa,pm,depth-1);visit(middle,b,pm,pb,depth-1)
        else:path.append(pb);max_error=max(max_error,error)
        if len(path)>65536:raise DwgError('SPLINE_TESSELLATION_BUDGET')
    if len(spans)>16384:raise DwgError('SPLINE_KNOT_BUDGET')
    for a,b in zip(spans,spans[1:]):
        for i in range(degree*2):
            x=a+(b-a)*i/(degree*2);y=a+(b-a)*(i+1)/(degree*2)
            visit(x,y,point(x),point(y),18)
    from .scene import integrate
    length=error=0.
    for a,b in zip(spans,spans[1:]):
        value,epsilon=integrate(speed,a,b,max(tolerance*.001,1e-8));length+=value;error+=epsilon
    return path,length,error,max_error
