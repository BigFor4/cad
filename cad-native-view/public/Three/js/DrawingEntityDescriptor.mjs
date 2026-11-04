import { sparseCurvePoints } from './DrawingSparseSnap.mjs'
import {getPolygonCentroid} from './DrawingArea.mjs'
import { Matrix4, Vector3 } from '../build/three.module.js'

const clone = value => JSON.parse(JSON.stringify(value))
const point = (value, units) => ({ x:value[0]/units, y:value[1]/units, z:(value[2] || 0)/units })
export const drawingSnapSourceId = (handle, instancePath = []) => `${String(handle || '')}@${Array.isArray(instancePath) ? instancePath.join('/') : String(instancePath || '')}`

// Read exact parameters already extracted from the native database. In
// particular, never classify a tessellated mesh/LineLoop from its bounding box.
export function geometryFromNativeEntry (entry) {
  if (!entry || entry.block || entry.modelSpace === false) return null
  const raw = entry.line || entry.circle || entry.arc || entry.polyline
  const units = Number(raw?.units) || 1
  if (entry.line) return {kind:'line',start:point(entry.line.points[0],units),end:point(entry.line.points[1],units)}
  if (entry.circle) return {kind:'circle',center:point(entry.circle.center,units),radius:entry.circle.radius/units,normal:entry.circle.normal || [0,0,1]}
  if (entry.arc) return {kind:'arc',center:point(entry.arc.center,units),start:point(entry.arc.start,units),sweep:entry.arc.sweep,normal:entry.arc.normal || [0,0,1]}
  if (entry.polyline) return {kind:'polyline',normal:entry.polyline.normal || [0,0,1],vertices:entry.polyline.points.map(p=>point(p,units)),closed:Boolean(entry.polyline.closed),bulges:entry.polyline.bulges || entry.polyline.points.map(()=>0),width:entry.polyline.width/units,startWidths:entry.polyline.startWidths?.map(n=>n/units),endWidths:entry.polyline.endWidths?.map(n=>n/units),variableWidth:Boolean(entry.polyline.variableWidth)}
  return null
}

export function attachDrawingEntityDescriptors (scene, appearance) {
  if (!appearance?.entries) return
  scene.updateMatrixWorld(true)
  scene.traverse(object=>{
    if (!object.geometry || object.userData?.odaMergedRender) return
    const handle=String(object.userData?.dwgNativeSourceHandle ?? object.userData?.handle ?? '')
    const entry=appearance.entries[handle],geometry=geometryFromNativeEntry(entry)
    if (!entry) return
    object.updateWorldMatrix(true,false)
    object.userData.drawingDescriptor={
      source:{handle,instancePath:[],fileId:scene.userData.fileId || null,version:scene.userData.version ?? null},
      geometry, style:{color:entry.color,linetype:entry.linetype,lineweight:entry.lineweight}, originalGeometry:geometry && clone(geometry), units:Number((entry.line||entry.circle||entry.arc||entry.polyline)?.units)||1,
      sceneToLocal:new Matrix4().copy(object.matrixWorld).invert().multiply(scene.matrixWorld).toArray(),
      topProjection:Boolean(scene.userData.dwgTopProjection),
      type:entry.type,layer:entry.layer,
      reason:geometry ? null : entry.block ? 'Block instance geometry requires an instance edit.' : 'Native geometry parameters are unavailable.'
    }
  })
}

export function descriptorPointToWorld (object, point) {
  const descriptor=object.userData.drawingDescriptor
  object.updateWorldMatrix(true,false)
  return new Vector3(-point.x,descriptor.topProjection ? 0 : point.z || 0,point.y)
    .applyMatrix4(new Matrix4().fromArray(descriptor.sceneToLocal)).applyMatrix4(object.matrixWorld)
}

export function nativeGeometrySnapData (object) {
  const descriptor=object.userData?.drawingDescriptor,g=descriptor?.geometry
  if (!g) return null
  const points=[],segments=[],add=(p,type,key)=>points.push({point:descriptorPointToWorld(object,p),type,id:`${descriptor.source.handle}:${descriptor.source.instancePath.join('/')}:${key}`})
  const segment=(a,b,i)=>{segments.push({start:descriptorPointToWorld(object,a),end:descriptorPointToWorld(object,b)});add({x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:((a.z||0)+(b.z||0))/2},'midpoint',`mid:${i}`)}
  if (g.kind==='line') {add(g.start,'endpoint','start');add(g.end,'endpoint','end');segment(g.start,g.end,0)}
  // A densely sampled straight-edged polyline keeps its real corners only.
  if (g.kind==='polyline' && g.vertices.length>16 && !g.bulges.some(Boolean)) {
    for(const candidate of sparseCurvePoints(g.vertices.map(p=>[p.x,p.y,p.z||0]),g.closed))add({x:candidate.point[0],y:candidate.point[1],z:candidate.point[2]},candidate.type,`sparse:${points.length}`)
    for(let i=0;i<g.vertices.length-(g.closed?0:1);i++)segments.push({start:descriptorPointToWorld(object,g.vertices[i]),end:descriptorPointToWorld(object,g.vertices[(i+1)%g.vertices.length])})
    return {points,segments}
  }
  if (g.kind==='polyline') {
    g.vertices.forEach((p,i)=>add(p,'endpoint',`vertex:${i}`))
    if(g.closed&&!g.bulges.some(Boolean)){const c=getPolygonCentroid(g.vertices.map(p=>({x:p.x,z:p.y})));if(c)add({x:c.x,y:c.z,z:g.vertices[0].z},'geometricCenter','centroid')}
    for(let i=0;i<g.vertices.length-(g.closed?0:1);i++) if(!g.bulges[i]) segment(g.vertices[i],g.vertices[(i+1)%g.vertices.length],i)
  }
  if (g.kind==='circle' || g.kind==='arc') {
    // A top projection cannot supply quadrant/radius picks for a tilted conic.
    if(g.kind==='circle')add(g.center,'center','center')
    if(Math.abs(g.normal[0])+Math.abs(g.normal[1])<1e-9) {
      const radius=g.radius ?? Math.hypot(g.start.x-g.center.x,g.start.y-g.center.y)
      const start=g.kind==='arc'?Math.atan2(g.start.y-g.center.y,g.start.x-g.center.x):0
      const inArc=angle=>g.kind==='circle' || ((angle-start+Math.PI*4)%(Math.PI*2))<=g.sweep+1e-12
      for(let i=0;g.kind==='circle'&&i<4;i++){const a=i*Math.PI/2;if(inArc(a))add({x:g.center.x+radius*Math.cos(a),y:g.center.y+radius*Math.sin(a),z:g.center.z},'quadrant',`quadrant:${i}`)}
      if(g.kind==='arc') for(const [key,a] of [['start',start],['end',start+g.sweep],['mid',start+g.sweep/2]])add({x:g.center.x+radius*Math.cos(a),y:g.center.y+radius*Math.sin(a),z:g.center.z},key==='mid'?'midpoint':'endpoint',key)
    }
  }
  for(const arc of nativeCircularSnapData(object)){if(g.kind==='polyline'){points.push({point:arc.center.clone(),type:'center',id:`${descriptor.source.handle}:arc:center:${points.length}`});const angle=arc.start+arc.sweep/2;points.push({point:arc.center.clone().addScaledVector(arc.axisX,Math.cos(angle)).addScaledVector(arc.axisZ,Math.sin(angle)),type:'midpoint',id:`${descriptor.source.handle}:arc:mid:${points.length}`})}}
  return {points,segments}
}

// Snap geometry is small compared with the tessellated drawing. Persist exact
// native points/segments in the prepared artifact so the editor can hydrate
// its indexes without re-extracting every vector on the first OSNAP gesture.
export function createPreparedSnapData (scene) {
  const entities = new Map()
  scene.updateMatrixWorld(true)
  scene.traverse(object => {
    const source = object.userData?.drawingDescriptor?.source
    if (!source?.handle || !object.geometry) return
    const sourceId = drawingSnapSourceId(source.handle, source.instancePath)
    const snaps = nativeGeometrySnapData(object)
    if (!snaps) return
    let record = entities.get(sourceId)
    if (!record) {
      record = { sourceId, handle: source.handle, instancePath: source.instancePath || [], points: [], segments: [], circles: [] }
      entities.set(sourceId, record)
    }
    const pointIds = new Set(record.points.map(candidate => candidate.id))
    for (const candidate of snaps.points) {
      const id = candidate.id || `${candidate.type}:${candidate.point.x}:${candidate.point.y}:${candidate.point.z}`
      if (!pointIds.has(id)) { record.points.push({ point: candidate.point.toArray(), type: candidate.type, id }); pointIds.add(id) }
    }
    const segmentIds = new Set(record.segments.map(segment => segment.key))
    for (const segment of snaps.segments) {
      const start = segment.start.toArray(), end = segment.end.toArray()
      const key = JSON.stringify(start) < JSON.stringify(end) ? `${JSON.stringify(start)}|${JSON.stringify(end)}` : `${JSON.stringify(end)}|${JSON.stringify(start)}`
      if (!segmentIds.has(key)) { record.segments.push({ start, end, key }); segmentIds.add(key) }
    }
    const circleIds = new Set(record.circles.map(circle => circle.key))
    for (const circle of nativeCircularSnapData(object)) {
      const value = {
        center: circle.center.toArray(), radiusX: circle.radiusX, radiusZ: circle.radiusZ,
        axisX: circle.axisX.toArray(), axisZ: circle.axisZ.toArray(), start: circle.start, sweep: circle.sweep
      }
      const key = JSON.stringify(value)
      if (!circleIds.has(key)) { record.circles.push({ ...value, key }); circleIds.add(key) }
    }
  })
  return { format: 'native-snap-v1', entities: [...entities.values()] }
}

// Exact circular arcs in world space. Unsupported tilted/nonuniform projections
// are omitted rather than supplying snaps on a tessellated approximation.
export function nativeCircularSnapData(object) {
 const d=object.userData?.drawingDescriptor,g=d?.geometry
 if(!g)return []
 const arcs=[],add=(center,radius,start=0,sweep=Math.PI*2)=>{
  const c=descriptorPointToWorld(object,center),x=descriptorPointToWorld(object,{...center,x:center.x+radius}).sub(c),y=descriptorPointToWorld(object,{...center,y:center.y+radius}).sub(c)
  if(Math.abs(x.y)+Math.abs(y.y)>1e-8||Math.abs(x.length()-y.length())>1e-8||Math.abs(x.dot(y))>1e-8)return
  arcs.push({center:c,radiusX:x.length(),radiusZ:y.length(),axisX:x,axisZ:y,start,sweep})
 }
 if((g.kind==='circle'||g.kind==='arc')&&Math.abs(g.normal?.[0]||0)+Math.abs(g.normal?.[1]||0)<1e-9)add(g.center,g.radius??Math.hypot(g.start.x-g.center.x,g.start.y-g.center.y),g.kind==='arc'?Math.atan2(g.start.y-g.center.y,g.start.x-g.center.x):0,g.sweep)
 if(g.kind==='polyline'&&Math.abs(g.normal?.[0]||0)+Math.abs(g.normal?.[1]||0)<1e-9)for(let i=0;i<g.vertices.length-(g.closed?0:1);i++){
  const b=g.bulges[i],a=g.vertices[i],q=g.vertices[(i+1)%g.vertices.length];if(!b)continue
  const center={x:(a.x+q.x)/2-(q.y-a.y)*(1-b*b)/(4*b),y:(a.y+q.y)/2+(q.x-a.x)*(1-b*b)/(4*b),z:a.z},radius=Math.hypot(a.x-center.x,a.y-center.y)
  add(center,radius,Math.atan2(a.y-center.y,a.x-center.x),4*Math.atan(b))
 }
 return arcs
}
export function pointOnNativeCircularSnap(arc,world) {
 const delta=world.clone().sub(arc.center),angle=Math.atan2(delta.dot(arc.axisZ)/arc.radiusZ,delta.dot(arc.axisX)/arc.radiusX),tau=Math.PI*2
 const sweep=arc.sweep??tau,start=arc.start||0,progress=((Math.sign(sweep)*(angle-start))%tau+tau)%tau
 return Math.abs(sweep)>=tau-1e-9||progress<=Math.abs(sweep)+1e-9
}
