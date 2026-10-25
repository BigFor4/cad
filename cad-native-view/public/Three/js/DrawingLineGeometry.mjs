import { Box3, Vector3 } from '../build/three.module.js'

export function getDrawingLineIndices (object) {
  const geometry = object?.geometry, position = geometry?.getAttribute('position')
  if (!position) return []
  const index = geometry.index, count = index?.count ?? position.count
  const start = Math.max(0, geometry.drawRange.start), end = Math.min(count, start + geometry.drawRange.count)
  const vertexAt = cursor => index ? index.getX(cursor) : cursor
  const valid = vertex => Number.isInteger(vertex) && vertex >= 0 && vertex < position.count &&
    Number.isFinite(position.getX(vertex) + position.getY(vertex) + position.getZ(vertex))
  const result = []
  const append = (a, b) => { if (valid(a) && valid(b)) result.push(a, b) }
  const step = object.isLineSegments ? 2 : 1
  for (let cursor = start; cursor + 1 < end; cursor += step) append(vertexAt(cursor), vertexAt(cursor + 1))
  if (object.isLineLoop && end - start > 2) append(vertexAt(end - 1), vertexAt(start))
  return result
}

export function getDrawingLinePositions (object) {
  const position = object?.geometry?.getAttribute('position'), result = []
  for (const vertex of getDrawingLineIndices(object)) result.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
  return result
}

// A curve is one unbranched connected chain. Index its endpoints spatially;
// scanning all preceding points and repeatedly splicing segments is quadratic
// on the CAD-wide line buffers produced by ODA.
export function getConnectedDrawingLinePoints (object) {
  const geometry = object?.geometry, position = geometry?.getAttribute('position')
  if (!position) return null
  const count = geometry.index?.count ?? position.count
  const start = Math.max(0, geometry.drawRange.start), end = Math.min(count, start + geometry.drawRange.count)
  const vertexAt = cursor => geometry.index ? geometry.index.getX(cursor) : cursor
  const pointAt = cursor => {
    const vertex = vertexAt(cursor)
    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= position.count) return null
    const point = new Vector3().fromBufferAttribute(position, vertex)
    return Number.isFinite(point.x + point.y + point.z) ? point : null
  }
  const points = [], bounds = new Box3()
  for (let cursor = start; cursor < end; cursor++) {
    const point = pointAt(cursor)
    if (!point) return null
    points.push(point); bounds.expandByPoint(point)
  }
  if (!object.isLineSegments) return points
  if (points.length < 6 || points.length % 2) return null
  const tolerance = Math.max(bounds.getSize(new Vector3()).length() * 1e-4, 1e-7)
  const cells = new Map(), nodes = [], edges = []
  const cellKey = (x, y, z) => `${x},${y},${z}`
  const nodeAt = point => {
    const x = Math.floor(point.x / tolerance), y = Math.floor(point.y / tolerance), z = Math.floor(point.z / tolerance)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      for (const node of cells.get(cellKey(x + dx, y + dy, z + dz)) || []) {
        if (node.point.distanceToSquared(point) <= tolerance * tolerance) return node
      }
    }
    const node = { point, edges: [], id: nodes.length }
    nodes.push(node)
    const key = cellKey(x, y, z)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(node)
    return node
  }
  for (let i = 0; i < points.length; i += 2) {
    const a = nodeAt(points[i]), b = nodeAt(points[i + 1])
    if (a === b) return null
    const edge = { a, b, used: false }
    a.edges.push(edge); b.edges.push(edge); edges.push(edge)
    if (a.edges.length > 2 || b.edges.length > 2) return null
  }
  let node = nodes.find(node => node.edges.length === 1) || nodes[0]
  const chain = [node.point.clone()]
  let used = 0
  while (used < edges.length) {
    const edge = node.edges.find(edge => !edge.used)
    if (!edge) return null
    edge.used = true; used++
    node = edge.a === node ? edge.b : edge.a
    chain.push(node.point.clone())
  }
  return chain
}
