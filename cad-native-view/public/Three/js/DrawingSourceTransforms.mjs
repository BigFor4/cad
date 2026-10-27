import { Object3D } from '../build/three.module.js'

// Batches draw world-space vertices; their hidden CAD sources exist for editing
// and selection only. Avoid recomposing those matrices on every camera frame.
// updateWorldMatrix remains intact so picking/export/edits can explicitly ask
// for current source transforms, including transforms inherited from a group.
export function updateDrawingSourceMatrixWorld (force) {
  if (this.odaMergedRecord && this.visible === false) return
  Object3D.prototype.updateMatrixWorld.call(this, force)
}
