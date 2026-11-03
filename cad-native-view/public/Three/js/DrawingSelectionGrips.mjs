// Display grips describe an entity, never its rendering tessellation. OSNAP
// keeps the complete index independently of this small visual selection set.
import {displayedCurveSnaps} from './DrawingDisplayedCurveSnaps.mjs';
const cache=new WeakMap();
export function selectionGripCandidates(candidates) {
 if(cache.has(candidates))return cache.get(candidates);
 const seen=new Set(),authored=new Set(),derived=[];const result=candidates.filter(candidate=>{
  const source=candidate.sourceObject,data=source?.userData||{},g=data.drawingDescriptor?.geometry;
  const kind=String(g?.kind||data.cadAnalytic?.geometry?.kind||data.entityType||data.drawType||'').toUpperCase();
  const edit=data.editData,positions=source?.geometry?.getAttribute('position');
  if(!g&&edit?.points?.length&&['ARC','SPLINE','CIRCLE'].includes(kind)){
   if(!authored.has(source)){
    authored.add(source);const add=(localPoint,type,index)=>derived.push({sourceObject:source,localPoint,point:source.localToWorld(localPoint.clone()),type,id:`${source.uuid}:curve:${index}`});
    if(kind==='CIRCLE'&&edit.points.length>=2){const center=edit.points[0],radius=Math.hypot(edit.points[1].x-center.x,edit.points[1].z-center.z);add(center.clone(),'center',0);for(let i=0;i<4;i++){const point=center.clone();point.x+=radius*Math.cos(i*Math.PI/2);point.z+=radius*Math.sin(i*Math.PI/2);add(point,'quadrant',i+1);}}
    else if(positions?.count){for(const [index,point] of (displayedCurveSnaps(source)?.points || []).entries())add(point.localPoint.clone(),point.type,index);}
   }return false;
  }
  if(['CIRCLE'].includes(kind)&&!['center','quadrant'].includes(candidate.type))return false;
  if(['ARC','ELLIPSE','SPLINE'].includes(kind)&&!['endpoint','midpoint'].includes(candidate.type))return false;
  if(g?.kind==='polyline'&&g.bulges?.some(Boolean)&&candidate.type==='center')return false;
  const point=candidate.localPoint||candidate.point;
  const key=`${source?.uuid||candidate.sourceId}:${point.x.toPrecision(12)},${point.y.toPrecision(12)},${point.z.toPrecision(12)}`;
  if(seen.has(key))return false;seen.add(key);return true;
 });result.push(...derived);cache.set(candidates,result);return result;
}
