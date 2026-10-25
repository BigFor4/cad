import { BufferAttribute, BufferGeometry, Vector3 } from '../build/three.module.js'
import { circleIntersectsPolygon, createBrushIndex, yieldDrawingWork } from './DrawingEraser.mjs'

const area = polygon => Math.abs(polygon.reduce((sum, p, i) => {
  const q = polygon[(i + 1) % polygon.length]
  return sum + p.x*q.z - q.x*p.z
}, 0)) / 2

function clip (polygon, a, b, inside) {
  const distance = p => (b.x-a.x)*(p.z-a.z)-(b.z-a.z)*(p.x-a.x)
  const result = []
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i+1)%polygon.length]
    const dp = distance(p), dq = distance(q)
    const keepP = inside ? dp >= 0 : dp <= 0, keepQ = inside ? dq >= 0 : dq <= 0
    if (keepP) result.push(p)
    if (keepP !== keepQ) {
      const t = dp / (dp-dq)
      result.push({ x:p.x+(q.x-p.x)*t, y:p.y+(q.y-p.y)*t, z:p.z+(q.z-p.z)*t, values:p.values.map((v,j)=>v+(q.values[j]-v)*t) })
    }
  }
  return result
}

// Subtract the filled brush from each triangle, retaining real glyph holes,
// UVs and the uncut portions of letters. A 32-sided disk is within 0.06px of
// a 12px-radius brush. Source buffers are never mutated (Undo retains them).
export function eraseMeshWithBrush (object, brushes, brushIndex = createBrushIndex(brushes)) {
  const work = eraseMeshSteps(object, brushes, brushIndex)
  let step
  do { step=work.next() } while(!step.done)
  return step.value
}

export async function eraseMeshWithBrushAsync (object, brushes, brushIndex = createBrushIndex(brushes)) {
  const work = eraseMeshSteps(object, brushes, brushIndex)
  let step
  while(!(step=work.next()).done) await yieldDrawingWork()
  return step.value
}

const diskCache = new WeakMap()
function* eraseMeshSteps (object, brushes, brushIndex) {
  const source = object.geometry, position = source?.attributes.position
  if (!position || !brushes.length) return null
  object.updateWorldMatrix(true,false)
  const inverse = object.matrixWorld.clone().invert(), point = new Vector3()
  const descriptors = Object.entries(source.attributes).filter(([name])=>name!=='position').map(([name,attribute])=>({name,attribute,values:[]}))
  const positions = [], groups = [], count = source.index?.count ?? position.count
  const start = Math.max(0,source.drawRange.start), end = Math.min(count,start+source.drawRange.count)
  let sliceStart=performance.now()
  let changed = false
  for (let cursor=start;cursor+2<end;cursor+=3) {
    if(performance.now()-sliceStart>7) { yield; sliceStart=performance.now() }
    const triangle = [0,1,2].map(i=>{
      const vertex=source.index?source.index.getX(cursor+i):cursor+i
      point.fromBufferAttribute(position,vertex).applyMatrix4(object.matrixWorld)
      return {x:point.x,y:point.y,z:point.z,values:descriptors.flatMap(({attribute})=>Array.from({length:attribute.itemSize},(_,j)=>attribute.array[vertex*attribute.itemSize+j]))}
    })
    const originalArea=area(triangle)
    if (originalArea < 1e-18) continue
    let pieces=[triangle]
    const bounds={minX:Math.min(...triangle.map(p=>p.x)),maxX:Math.max(...triangle.map(p=>p.x)),minZ:Math.min(...triangle.map(p=>p.z)),maxZ:Math.max(...triangle.map(p=>p.z))}
    for (const brush of brushIndex.query(bounds)) {
      if(performance.now()-sliceStart>7) { yield; sliceStart=performance.now() }
      // Entire tiny glyph triangles often fit within one disk. Avoid emitting
      // dozens of clipped polygons that the next sample immediately removes.
      const innerRadius=brush.radius*Math.cos(Math.PI/32)
      if(triangle.every(p=>Math.hypot(p.x-brush.x,p.z-brush.z)<innerRadius)) { pieces=[]; break }
      let disk=diskCache.get(brush)
      if(!disk) {
        disk=Array.from({length:32},(_,i)=>({x:brush.x+brush.radius*Math.cos(i*Math.PI/16),z:brush.z+brush.radius*Math.sin(i*Math.PI/16)}))
        diskCache.set(brush,disk)
      }
      const next=[]
      for (const polygon of pieces) {
        if (!circleIntersectsPolygon(brush,polygon)) { next.push(polygon); continue }
        let inner=polygon
        for(let i=0;i<disk.length&&inner.length>=3;i++) {
          const a=disk[i],b=disk[(i+1)%disk.length],outside=clip(inner,a,b,false)
          if(outside.length>=3&&area(outside)>1e-18) next.push(outside)
          inner=clip(inner,a,b,true)
        }
      }
      pieces=next
      if(!pieces.length) break
    }
    if (originalArea-pieces.reduce((sum,p)=>sum+area(p),0)>Math.max(originalArea*1e-9,1e-18)) changed=true
    const materialIndex=source.groups.find(group=>cursor>=group.start&&cursor<group.start+group.count)?.materialIndex || 0
    const groupStart=positions.length/3
    for(const polygon of pieces) for(let i=1;i+1<polygon.length;i++) {
      for(const vertex of [polygon[0],polygon[i],polygon[i+1]]) {
        point.set(vertex.x,vertex.y,vertex.z).applyMatrix4(inverse)
        positions.push(point.x,point.y,point.z)
        let offset=0
        for(const descriptor of descriptors) {
          descriptor.values.push(...vertex.values.slice(offset,offset+descriptor.attribute.itemSize));offset+=descriptor.attribute.itemSize
        }
      }
    }
    const added=positions.length/3-groupStart
    if(added) {
      const last=groups[groups.length-1]
      if(last&&last.materialIndex===materialIndex) last.count+=added
      else groups.push({start:groupStart,count:added,materialIndex})
    }
  }
  if(!changed) return null
  const geometry=new BufferGeometry().setAttribute('position',new BufferAttribute(new Float32Array(positions),3))
  for(const {name,attribute,values} of descriptors) geometry.setAttribute(name,new BufferAttribute(new attribute.array.constructor(values),attribute.itemSize,attribute.normalized))
  if(source.groups.length) for(const group of groups) geometry.addGroup(group.start,group.count,group.materialIndex)
  geometry.computeBoundingBox();geometry.computeBoundingSphere()
  return geometry
}
