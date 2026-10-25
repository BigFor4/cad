import { Box3, Frustum, Matrix4, Vector3 } from '../build/three.module.js'

// World-space BVH survives camera changes. A CSS aperture becomes a narrow
// frustum, so elevated/parented geometry is included without assuming CAD Y=0.
export function createDrawingSnapIndex (entries) {
  const items = entries.map((entry, order) => ({ entry, order, bounds: new Box3().setFromPoints(entry.point ? [entry.point] : [entry.start, entry.end]) }))
  function build (items) {
    if (!items.length) return null
    const bounds = new Box3().makeEmpty()
    for (const item of items) bounds.union(item.bounds)
    if (items.length <= 16) return { bounds, items }
    const size = bounds.getSize(new Vector3()), axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z'
    items.sort((a,b) => (a.bounds.min[axis]+a.bounds.max[axis]) - (b.bounds.min[axis]+b.bounds.max[axis]) || a.order-b.order)
    const split = items.length >> 1
    return { bounds, left:build(items.slice(0,split)), right:build(items.slice(split)) }
  }
  const root = build(items)
  return {
    // Refit after a rigid object transform without resorting or rebuilding the
    // BVH. Snap entries retain their source-local coordinates in the viewport.
    refit () {
      for (const item of items) item.bounds.setFromPoints(item.entry.point ? [item.entry.point] : [item.entry.start, item.entry.end])
      function refitNode (node) {
        if (!node) return null
        node.bounds.makeEmpty()
        if (node.items) for (const item of node.items) node.bounds.union(item.bounds)
        else node.bounds.union(refitNode(node.left)).union(refitNode(node.right))
        return node.bounds
      }
      refitNode(root)
      return this
    },
    query (pointer, view, aperture = 13) {
      const { camera, viewportRectCss: rect } = view
      if (!(rect.width > 0 && rect.height > 0 && aperture > 0)) return []
      camera.updateMatrixWorld(true)
      const x = (pointer.x-rect.left)*2/rect.width-1, y = 1-(pointer.y-rect.top)*2/rect.height
      const sx = rect.width/(2*aperture), sy = rect.height/(2*aperture)
      const crop = new Matrix4().set(sx,0,0,-x*sx, 0,sy,0,-y*sy, 0,0,1,0, 0,0,0,1)
      const frustum = new Frustum().setFromProjectionMatrix(crop.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse))
      const result=[]
      function visit (node) {
        if (!node || !frustum.intersectsBox(node.bounds)) return
        if (node.items) { for (const item of node.items) if (frustum.intersectsBox(item.bounds)) result.push(item) }
        else { visit(node.left);visit(node.right) }
      }
      visit(root)
      return result.sort((a,b)=>a.order-b.order).map(item=>item.entry)
    }
  }
}

// Perspective screen fractions differ from world fractions along a segment.
export function drawingSegmentWorldFraction (screenFraction, start, end, camera) {
  if (!camera.isPerspectiveCamera) return screenFraction
  const a = start.clone().applyMatrix4(camera.matrixWorldInverse), b = end.clone().applyMatrix4(camera.matrixWorldInverse)
  const denominator = (1-screenFraction)*b.z + screenFraction*a.z
  return denominator ? screenFraction*a.z/denominator : NaN
}

// Imported drawings sometimes contain a circle only as a dense, connected
// LineSegments approximation. Those vertices are tessellation samples, not CAD
// endpoints or midpoints. Recognize a closed, near-planar ring so the viewport
// can expose center/quadrant snaps instead of dozens of false E/M points.
export function inferTessellatedCircle (points, { minSegments = 16, relativeTolerance = 0.015 } = {}) {
  if (!Array.isArray(points) || points.length < minSegments * 2 || points.length % 2) return null
  const segmentCount = points.length / 2
  if (segmentCount < minSegments || points.some(point => !point || ![point.x, point.y, point.z].every(Number.isFinite))) return null

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y)
    minZ = Math.min(minZ, point.z); maxZ = Math.max(maxZ, point.z)
  }
  const extent = Math.max(maxX - minX, maxZ - minZ)
  if (!(extent > 0) || maxY - minY > extent * relativeTolerance) return null

  const starts = []
  for (let i = 0; i < points.length; i += 2) starts.push(points[i])
  const center = points[0].clone()
  center.set(0, starts.reduce((sum, point) => sum + point.y, 0) / segmentCount, 0)
  for (const point of starts) { center.x += point.x / segmentCount; center.z += point.z / segmentCount }

  const radii = starts.map(point => Math.hypot(point.x - center.x, point.z - center.z))
  const radius = radii.reduce((sum, value) => sum + value, 0) / segmentCount
  if (!(radius > 0) || radii.some(value => Math.abs(value - radius) > radius * relativeTolerance)) return null

  const connectionTolerance = Math.max(radius * relativeTolerance * 2, 1e-7)
  for (let i = 0; i < segmentCount; i++) {
    const end = points[i * 2 + 1]
    const nextStart = points[((i + 1) % segmentCount) * 2]
    if (end.distanceTo(nextStart) > connectionTolerance) return null
  }

  const angles = starts.map(point => Math.atan2(point.z - center.z, point.x - center.x)).sort((a, b) => a - b)
  let largestGap = angles[0] + Math.PI * 2 - angles[angles.length - 1]
  for (let i = 1; i < angles.length; i++) largestGap = Math.max(largestGap, angles[i] - angles[i - 1])
  if (largestGap > Math.PI * 2 / segmentCount * 2.5) return null
  return { center, radius }
}
