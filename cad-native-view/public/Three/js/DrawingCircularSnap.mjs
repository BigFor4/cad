// Exact XY (Three XZ) intersections, independent of render tessellation.
export function segmentCircleIntersections(start,end,center,radius) {
 const dx=end.x-start.x,dz=end.z-start.z,a=dx*dx+dz*dz
 if(!a)return []
 const x=start.x-center.x,z=start.z-center.z,b=2*(x*dx+z*dz),c=x*x+z*z-radius*radius,disc=b*b-4*a*c
 if(disc < -1e-10)return []
 const roots=disc<=1e-10?[-b/(2*a)]:[(-b-Math.sqrt(disc))/(2*a),(-b+Math.sqrt(disc))/(2*a)]
 return roots.filter(t=>t>=-1e-12&&t<=1+1e-12).map(t=>({x:start.x+t*dx,y:(start.y||0)+t*((end.y||0)-(start.y||0)),z:start.z+t*dz}))
}
export function circleIntersections(a,b) {
 const dx=b.center.x-a.center.x,dz=b.center.z-a.center.z,d=Math.hypot(dx,dz),r=a.radiusX,s=b.radiusX
 if(d<1e-12||d>r+s+1e-10||d<Math.abs(r-s)-1e-10)return []
 const t=(r*r-s*s+d*d)/(2*d),h=Math.sqrt(Math.max(0,r*r-t*t)),x=a.center.x+t*dx/d,z=a.center.z+t*dz/d
 return (h<1e-10?[1]:[-1,1]).map(sign=>({x:x-sign*h*dz/d,y:a.center.y||0,z:z+sign*h*dx/d}))
}
