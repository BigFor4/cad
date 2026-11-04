import { Object3D } from '../build/three.module.js'

// Batches draw world-space vertices; their hidden CAD sources exist for editing
// and selection only. Avoid recomposing those matrices on every camera frame.
// updateWorldMatrix remains intact so picking/export/edits can explicitly ask
// for current source transforms, including transforms inherited from a group.
export function updateDrawingSourceMatrixWorld (force) {
  if (this.odaBatchedOnly || this.odaMergedRecord && this.visible === false) return
  Object3D.prototype.updateMatrixWorld.call(this, force)
}

// Logical entity wrappers contain no renderable geometry after batching. The
// renderer can skip their static matrix trees; explicit updateWorldMatrix calls
// used by picking, export and commands still resolve the current transforms.
export function freezeDrawingBatchedGroups(root) {
 const visit=object=>{
  for(const child of object.children)visit(child)
  object.odaBatchedVertexCount=object.odaMergedRecord?.vertexCount || object.children.reduce((count,child)=>count+(child.odaBatchedVertexCount||0),0)
  if(object===root || !object.isGroup || !object.children.length)return
  if(object.children.every(child=>child.odaBatchedOnly || child.odaMergedRecord && child.visible===false)){
   object.odaBatchedOnly=true;object.updateMatrixWorld=updateDrawingSourceMatrixWorld
  }
 }
 visit(root)
}
