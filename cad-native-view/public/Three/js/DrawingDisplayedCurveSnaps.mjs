import {Vector3} from '../build/three.module.js';

// Older tiles contain only display vertices. Use the retained CAD entity type
// to reduce their grips, instead of treating every tessellation vertex as an end.
const cache=new WeakMap();
export function displayedCurveSnaps(source) {
  const kind=String(source.userData?.entityType || source.userData?.cadSourceEntity?.nativeType || source.userData?.drawType || source.userData?.editData?.type || '').toUpperCase();
  if(!['CIRCLE','ARC','SPLINE','ELLIPSE'].includes(kind))return null;
  const geometry=source.geometry,position=geometry?.getAttribute('position');
  if(!position)return null;
  const previous=cache.get(geometry);
  if(previous?.attribute===position && previous.version===position.version && previous.kind===kind)return previous.result;
  const points=[],index=geometry.index,count=index?.count ?? position.count;
  const first=Math.max(0,geometry.drawRange.start),last=Math.min(count,first+geometry.drawRange.count);
  for(let i=first;i<last;i++){
    const point=new Vector3().fromBufferAttribute(position,index?index.getX(i):i);
    if(!points.length || point.distanceToSquared(points.at(-1))>1e-16)points.push(point);
  }
  if(points.length<2)return null;
  let result;
  if(kind==='CIRCLE'){
    if(points[0].distanceToSquared(points.at(-1))<1e-12)points.pop();
    if(points.length<3)return null;
    const min=points[0].clone(),max=min.clone();for(const p of points){min.min(p);max.max(p);}
    const axes=['x','y','z'].sort((a,b)=>(max[b]-min[b])-(max[a]-min[a]));
    const [x,y]=axes,a=points[0],b=points[Math.floor(points.length/3)],c=points[Math.floor(points.length*2/3)];
    const bx=b[x]-a[x],by=b[y]-a[y],cx=c[x]-a[x],cy=c[y]-a[y],d=2*(bx*cy-by*cx);
    const center=points.reduce((sum,p)=>sum.add(p),new Vector3()).multiplyScalar(1/points.length);
    let radius=null;
    if(Math.abs(d)>1e-12){
      const fit=a.clone();fit[x]+=((bx*bx+by*by)*cy-(cx*cx+cy*cy)*by)/d;fit[y]+=(bx*(cx*cx+cy*cy)-cx*(bx*bx+by*by))/d;
      const r=fit.distanceTo(a);
      if(points.every(p=>Math.abs(p.distanceTo(fit)-r)<=Math.max(1e-5,r*1e-3))){center.copy(fit);radius=r;}
    }
    const grips=[{localPoint:center,type:'center'}];
    for(const [axis,sign] of [[x,1],[y,1],[x,-1],[y,-1]]){
      const point=radius===null?points.reduce((best,p)=>sign*p[axis]>sign*best[axis]?p:best).clone():center.clone();
      if(radius!==null)point[axis]+=sign*radius;
      grips.push({localPoint:point,type:'quadrant'});
    }
    result={points:grips};
    if(radius!==null){const axisX=new Vector3(),axisY=new Vector3();axisX[x]=radius;axisY[y]=radius;result.circle={center,axisX,axisY,radius};}
  } else {
    let length=0;for(let i=1;i<points.length;i++)length+=points[i].distanceTo(points[i-1]);
    let remaining=length/2,mid=points[0].clone();
    for(let i=1;i<points.length;i++){const distance=points[i].distanceTo(points[i-1]);if(remaining<=distance){mid.copy(points[i-1]).lerp(points[i],distance?remaining/distance:0);break;}remaining-=distance;}
    result={points:[{localPoint:points[0],type:'endpoint'},{localPoint:mid,type:'midpoint'},{localPoint:points.at(-1),type:'endpoint'}]};
  }
  cache.set(geometry,{attribute:position,version:position.version,kind,result});return result;
}
