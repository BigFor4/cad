import { Box3, Vector3 } from '../build/three.module.js'

export function centerEditableDrawingGroup (object) {
  const data = object?.userData?.editData
  const symbol = object?.userData?.drawType === 'apartment-symbol'
  if ((!data?.points?.length && !symbol) || object.geometry || data?.type === 'textBox') return false
  if (object.userData.centeredPivot) return true
  const bounds = new Box3()
  if (data?.points?.length) bounds.setFromPoints(data.points)
  else {
    object.updateWorldMatrix(true, true)
    const point = new Vector3()
    object.traverse(child => {
      const positions = child.geometry?.getAttribute('position')
      if (!positions) return
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld)
        bounds.expandByPoint(object.worldToLocal(point))
      }
    })
  }
  if (bounds.isEmpty()) return false
  const center = bounds.getCenter(new Vector3())
  for (const child of object.children) child.position.sub(center)
  for (const point of data?.points || []) point.sub(center)
  object.traverse(child => {
    const segment = child.userData?.measureSegment
    if (segment && child.parent === object) { segment.start.sub(center); segment.finish.sub(center) }
  })
  if (object.userData.centroid?.isVector3) object.userData.centroid.sub(center)
  object.position.add(center.clone().multiply(object.scale).applyQuaternion(object.quaternion))
  object.userData.centeredPivot = true
  object.updateMatrixWorld(true)
  return true
}
