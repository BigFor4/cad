import {Matrix4,Vector3} from '../build/three.module.js'
import {LineSegmentsGeometry} from '../examples/jsm/lines/LineSegmentsGeometry.js'
import {Wireframe} from '../examples/jsm/lines/Wireframe.js'

// Preserve each cached contour, but submit all selected outlines in one draw.
// Only changed source matrices rewrite their corresponding GPU buffer range.
export function createDrawingSelectionBatch(overlays,material) {
 const entries=[];let count=0
 for(const overlay of overlays){
  const start=overlay.geometry?.attributes.instanceStart,end=overlay.geometry?.attributes.instanceEnd,source=overlay.userData.highlightSource
  if(!source||!start||!end)continue
  entries.push({source,start,end,offset:count*6,matrix:null});count+=start.count
 }
 if(!count)return null
 const positions=new Float32Array(count*6),geometry=new LineSegmentsGeometry(),point=new Vector3()
 const batch=new Wireframe(geometry,material)
 batch.name='Batched selection outlines';batch.renderOrder=1000;batch.frustumCulled=false;batch.userData.disposeGeometry=true
 batch.odaSyncSelectionBatch=()=>{
  let changed=false
  // Runs before every frame: refresh each shared parent chain once, then only
  // the sources themselves (per-source updateWorldMatrix(true) recomputed the
  // whole ancestor chain thousands of times per frame).
  const parents=new Set()
  for(const entry of entries){
   const parent=entry.source.parent
   if(parent&&!parents.has(parent)){parent.updateWorldMatrix(true,false);parents.add(parent)}
   entry.source.updateWorldMatrix(false,false)
   if(entry.matrix?.equals(entry.source.matrixWorld))continue
   entry.matrix ||= new Matrix4();entry.matrix.copy(entry.source.matrixWorld)
   for(let i=0;i<entry.start.count;i++){
    point.fromBufferAttribute(entry.start,i).applyMatrix4(entry.matrix).toArray(positions,entry.offset+i*6)
    point.fromBufferAttribute(entry.end,i).applyMatrix4(entry.matrix).toArray(positions,entry.offset+i*6+3)
   }
   changed=true
  }
  if(changed){
   if(!geometry.attributes.instanceStart)geometry.setPositions(positions)
   else geometry.attributes.instanceStart.data.needsUpdate=true
  }
 }
 batch.odaSyncSelectionBatch()
 return batch
}
