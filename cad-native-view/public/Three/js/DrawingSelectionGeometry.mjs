import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from '../build/three.module.js'

// ODA splits a single text entity at the GLTF vertex limit, sometimes in the
// middle of a glyph. Cancel shared triangle edges across those fragments in
// one coordinate frame, rather than outlining the artificial buffer seams.
export function getMeshGroupBoundarySegments (objects, planarTolerance = 1e-5) {
  if (!objects.length) return null
  objects.forEach(object => object.updateWorldMatrix(true, false))
  const inverse = new Matrix4().copy(objects[0].matrixWorld).invert()
  const matrix = new Matrix4(), point = new Vector3(), positions = []
  for (const object of objects) {
    const geometry = object.geometry, position = geometry?.getAttribute('position')
    if (!position) continue
    matrix.multiplyMatrices(inverse, object.matrixWorld)
    const index = geometry.index, count = index?.count ?? position.count
    const start = Math.max(0, geometry.drawRange.start)
    const end = Math.min(count, start + geometry.drawRange.count)
    for (let cursor = start; cursor + 2 < end; cursor += 3) {
      const vertices = [0, 1, 2].map(offset => index ? index.getX(cursor + offset) : cursor + offset)
      if (!vertices.every(vertex => Number.isInteger(vertex) && vertex >= 0 && vertex < position.count)) continue
      for (const vertex of vertices) {
        point.fromBufferAttribute(position, vertex).applyMatrix4(matrix)
        positions.push(point.x, point.y, point.z)
      }
    }
  }
  // Retain the input precision when bringing centered and uncentered source
  // buffers together. Another Float32 conversion can reopen their shared seam.
  const merged = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float64Array(positions), 3))
  try { return getMeshBoundarySegments(merged, planarTolerance) } finally { merged.dispose() }
}

export function getMeshBoundarySegments (geometry, planarTolerance = 1e-5) {
  const position = geometry?.getAttribute('position')
  if (!position || position.count < 3) return null
  const index = geometry.index
  const count = index ? index.count : position.count
  const start = Math.max(0, geometry.drawRange.start)
  const end = Math.min(count, start + geometry.drawRange.count)
  const vertexAt = cursor => index ? index.getX(cursor) : cursor
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let vertex = 0; vertex < position.count; vertex++) {
    const point = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
    if (!point.every(Number.isFinite)) continue
    point.forEach((value, axis) => {
      min[axis] = Math.min(min[axis], value)
      max[axis] = Math.max(max[axis], value)
    })
  }
  const size = min.every(Number.isFinite) ? new Vector3(max[0] - min[0], max[1] - min[1], max[2] - min[2]) : null
  const largestSize = size ? Math.max(size.x, size.y, size.z) : 0
  const weldTolerance = Math.max(largestSize * 1e-6, 1e-7)
  const dimensions = size ? [size.x, size.y, size.z] : []
  const flatAxis = dimensions.length ? dimensions.indexOf(Math.min(...dimensions)) : -1
  const planar = size && dimensions[flatAxis] <= Math.max(largestSize * planarTolerance, 1e-6)
  const keys = new Map()
  const vertexKey = vertex => {
    if (keys.has(vertex)) return keys.get(vertex)
    const coordinates = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
    // Text can arrive as two nearly coincident front/back surfaces. For text
    // selection, project the tolerated thickness to one plane before welding
    // so duplicate faces do not become doubled or triangulated highlights.
    if (planar) coordinates[flatAxis] = 0
    const key = coordinates.every(Number.isFinite) ? coordinates.map(value => Math.round(value / weldTolerance)).join(',') : null
    keys.set(vertex, key)
    return key
  }
  const faces = new Set()
  const edges = new Map()
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const ab = new Vector3(), ac = new Vector3(), cross = new Vector3()
  for (let cursor = start; cursor + 2 < end; cursor += 3) {
    const triangle = [vertexAt(cursor), vertexAt(cursor + 1), vertexAt(cursor + 2)]
    if (!triangle.every(vertex => Number.isInteger(vertex) && vertex >= 0 && vertex < position.count)) continue
    const triangleKeys = triangle.map(vertexKey)
    if (triangleKeys.includes(null) || new Set(triangleKeys).size < 3) continue
    a.fromBufferAttribute(position, triangle[0])
    b.fromBufferAttribute(position, triangle[1])
    c.fromBufferAttribute(position, triangle[2])
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    const edgeLengthSquared = Math.max(ab.lengthSq(), ac.lengthSq(), b.distanceToSquared(c))
    // Float32 tessellation can contain collinear bridge triangles. They have
    // no visible fill and must not contribute connections between glyphs.
    if (cross.crossVectors(ab, ac).lengthSq() <= edgeLengthSquared ** 2 * 1e-14) continue
    const faceKey = triangleKeys.slice().sort().join('|')
    // Zero-depth text can include coincident front and back faces.
    if (faces.has(faceKey)) continue
    faces.add(faceKey)
    for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
      const next = (edgeIndex + 1) % 3
      const firstKey = triangleKeys[edgeIndex], secondKey = triangleKeys[next]
      const key = firstKey < secondKey ? `${firstKey}|${secondKey}` : `${secondKey}|${firstKey}`
      const edge = edges.get(key)
      if (edge) edge.count++
      else edges.set(key, { first: triangle[edgeIndex], second: triangle[next], count: 1 })
    }
  }
  const segments = []
  for (const edge of edges.values()) {
    if (edge.count !== 1) continue
    for (const vertex of [edge.first, edge.second]) segments.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
  }
  const mergedSegments = removeOverlappingPlanarEdges(segments)
  // Planar meshes are highlighted from their true boundary only. Falling back
  // to EdgesGeometry when a tessellated circle has coincident front/back faces
  // exposes every triangle edge (and can look like a spoked polygon).
  if (planar) return fitCircularBoundary(mergedSegments, size, weldTolerance) || mergedSegments
  // Closed 3D meshes still need the ordinary crease-edge highlight fallback.
  return mergedSegments.length || faces.size === 0 ? mergedSegments : null
}

function fitCircularBoundary (segments, size, tolerance) {
  if (segments.length < 36) return null
  const dimensions = [size.x, size.y, size.z]
  const flatAxis = dimensions.indexOf(Math.min(...dimensions))
  const axes = [0, 1, 2].filter(axis => axis !== flatAxis)
  const vertexMap = new Map()
  for (let cursor = 0; cursor + 5 < segments.length; cursor += 6) {
    for (const offset of [0, 3]) {
      const point = [segments[cursor + offset], segments[cursor + offset + 1], segments[cursor + offset + 2]]
      const key = point.map(value => Math.round(value / tolerance)).join(',')
      if (!vertexMap.has(key)) vertexMap.set(key, point)
    }
  }
  const points = [...vertexMap.values()]
  // A regular hexagon or octagon also lies on a perfect circumcircle. Keep
  // those true polygon boundaries in selection; smooth only densely sampled
  // circular boundaries (coarse polyline circles are recovered during load).
  if (points.length < 12) return null
  // A thin curved glyph stroke can fit a circle whose center is far outside
  // the text. A radial fit alone must never extrapolate that arc into a full
  // circumference. Require one closed contour (no holes or separate glyphs).
  const adjacency = new Map([...vertexMap.keys()].map(key => [key, new Set()]))
  const keyAt = offset => segments.slice(offset, offset + 3).map(value => Math.round(value / tolerance)).join(',')
  for (let cursor = 0; cursor + 5 < segments.length; cursor += 6) {
    const first = keyAt(cursor), second = keyAt(cursor + 3)
    adjacency.get(first).add(second)
    adjacency.get(second).add(first)
  }
  if ([...adjacency.values()].some(neighbors => neighbors.size !== 2)) return null
  const visited = new Set(), pending = [vertexMap.keys().next().value]
  while (pending.length) {
    const key = pending.pop()
    if (visited.has(key)) continue
    visited.add(key)
    for (const neighbor of adjacency.get(key)) if (!visited.has(neighbor)) pending.push(neighbor)
  }
  if (visited.size !== points.length) return null
  const a = points[0], b = points[Math.floor(points.length / 3)], c = points[Math.floor(points.length * 2 / 3)]
  const ax = a[axes[0]], ay = a[axes[1]], bx = b[axes[0]], by = b[axes[1]], cx = c[axes[0]], cy = c[axes[1]]
  const determinant = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
  if (Math.abs(determinant) <= tolerance * tolerance) return null
  const a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy
  const center = [0, 0]
  center[0] = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / determinant
  center[1] = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / determinant
  const radii = points.map(point => Math.hypot(point[axes[0]] - center[0], point[axes[1]] - center[1]))
  const radius = radii.reduce((sum, value) => sum + value, 0) / radii.length
  if (!(radius > 0) || radii.some(value => Math.abs(value - radius) > Math.max(radius * 0.01, tolerance * 2))) return null
  const angles = points.map(point => Math.atan2(point[axes[1]] - center[1], point[axes[0]] - center[0])).sort((a, b) => a - b)
  if (angles.some((angle, i) => (i + 1 < angles.length ? angles[i + 1] : angles[0] + Math.PI * 2) - angle > Math.PI / 3)) return null
  const plane = points.reduce((sum, point) => sum + point[flatAxis], 0) / points.length
  const circle = []
  const count = 96
  for (let index = 0; index < count; index++) {
    const firstAngle = index * Math.PI * 2 / count
    const secondAngle = (index + 1) * Math.PI * 2 / count
    for (const angle of [firstAngle, secondAngle]) {
      const point = [0, 0, 0]
      point[axes[0]] = center[0] + Math.cos(angle) * radius
      point[axes[1]] = center[1] + Math.sin(angle) * radius
      point[flatAxis] = plane
      circle.push(...point)
    }
  }
  return circle
}

export function removeOverlappingPlanarEdges (segments) {
  if (segments.length < 12) return segments
  const bounds = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]]
  for (let cursor = 0; cursor < segments.length; cursor += 3) {
    for (let axis = 0; axis < 3; axis++) {
      bounds[axis][0] = Math.min(bounds[axis][0], segments[cursor + axis])
      bounds[axis][1] = Math.max(bounds[axis][1], segments[cursor + axis])
    }
  }
  const sizes = bounds.map(([min, max]) => max - min)
  const largestSize = Math.max(...sizes)
  if (Math.min(...sizes) > Math.max(largestSize * 1e-5, 1e-6)) return segments
  const flatAxis = sizes.indexOf(Math.min(...sizes))
  const axes = [0, 1, 2].filter(axis => axis !== flatAxis)
  const groups = new Map()
  const directionScale = 1e6
  const coordinateScale = 1e5
  for (let cursor = 0; cursor < segments.length; cursor += 6) {
    let x = segments[cursor + axes[0]], y = segments[cursor + axes[1]]
    let endX = segments[cursor + 3 + axes[0]], endY = segments[cursor + 3 + axes[1]]
    let dx = endX - x, dy = endY - y
    const length = Math.hypot(dx, dy)
    if (length <= 1e-8) continue
    dx /= length
    dy /= length
    if (dx < -1e-8 || (Math.abs(dx) <= 1e-8 && dy < 0)) {
      dx = -dx
      dy = -dy
      ;[x, endX] = [endX, x]
      ;[y, endY] = [endY, y]
    }
    const offset = -dy * x + dx * y
    const plane = segments[cursor + flatAxis]
    const key = `${Math.round(dx * directionScale)},${Math.round(dy * directionScale)},${Math.round(offset * coordinateScale)},${Math.round(plane * coordinateScale)}`
    let group = groups.get(key)
    if (!group) {
      group = { x, y, dx, dy, plane, events: [] }
      groups.set(key, group)
    }
    const first = (x - group.x) * group.dx + (y - group.y) * group.dy
    const second = (endX - group.x) * group.dx + (endY - group.y) * group.dy
    group.events.push([Math.min(first, second), 1], [Math.max(first, second), -1])
  }

  const result = []
  const tolerance = 1 / coordinateScale
  for (const group of groups.values()) {
    group.events.sort((first, second) => first[0] - second[0])
    const events = []
    for (const [distance, delta] of group.events) {
      const previous = events[events.length - 1]
      if (previous && Math.abs(distance - previous.distance) <= tolerance) previous.delta += delta
      else events.push({ distance, delta })
    }
    let overlapCount = 0
    for (let index = 0; index + 1 < events.length; index++) {
      overlapCount += events[index].delta
      const start = events[index].distance
      const end = events[index + 1].distance
      if (overlapCount !== 1 || end - start <= tolerance) continue
      const first = [0, 0, 0], second = [0, 0, 0]
      first[axes[0]] = group.x + group.dx * start
      first[axes[1]] = group.y + group.dy * start
      second[axes[0]] = group.x + group.dx * end
      second[axes[1]] = group.y + group.dy * end
      first[flatAxis] = second[flatAxis] = group.plane
      result.push(...first, ...second)
    }
  }
  return result
}
