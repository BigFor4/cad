import { createDrawingBoundsIndex } from './DrawingBoundsIndex.mjs'
import { yieldDrawingTask } from './DrawingYield.mjs'
import { Box3, Vector3 } from '../build/three.module.js'
import { getExplicitDrawingEntityType, getExplicitDrawingLayerName, isDrawingTextEntity } from './DrawingLayerMetadata.mjs'
import { getActiveDrawingGeometryBounds, isImportedTextGlyphMesh } from './DrawingTextRendering.mjs'

const TEXT_PROXIMITY_FACTOR = 0.25
const MAX_ARTIFACT_SIZE_FACTOR = 0.2
const MIN_UNCLASSIFIED_TEXT_VERTICES = 24

export function removeDegenerateMeshTriangles (scene) {
  let removed = 0
  const a = new Vector3(), b = new Vector3(), c = new Vector3()
  const ab = new Vector3(), ac = new Vector3(), cross = new Vector3()
  scene.traverse(object => {
    const geometry = object.isMesh && object.geometry
    const position = geometry?.getAttribute('position')
    if (!position || geometry.morphAttributes?.position?.length || geometry.drawRange.start !== 0) return
    const elementCount = geometry.index?.count ?? position.count
    if (geometry.drawRange.count !== Infinity && geometry.drawRange.count < elementCount) return

    const ranges = geometry.groups.length ? geometry.groups.map(group => [group.start, group.start + group.count]) : [[0, elementCount]]
    const kept = []
    const nextGroups = []
    for (const [rangeStart, rangeEnd] of ranges) {
      const first = kept.length
      const start = Math.max(0, rangeStart)
      const end = Math.min(elementCount, rangeEnd)
      for (let cursor = start; cursor + 2 < end; cursor += 3) {
        const triangle = geometry.index
          ? [geometry.index.getX(cursor), geometry.index.getX(cursor + 1), geometry.index.getX(cursor + 2)]
          : [cursor, cursor + 1, cursor + 2]
        if (!triangle.every(index => Number.isInteger(index) && index >= 0 && index < position.count)) { removed++; continue }
        a.fromBufferAttribute(position, triangle[0])
        b.fromBufferAttribute(position, triangle[1])
        c.fromBufferAttribute(position, triangle[2])
        ab.subVectors(b, a)
        ac.subVectors(c, a)
        const longestEdgeSquared = Math.max(ab.lengthSq(), ac.lengthSq(), b.distanceToSquared(c))
        if (cross.crossVectors(ab, ac).lengthSq() <= longestEdgeSquared ** 2 * 1e-14) { removed++; continue }
        kept.push(...triangle)
      }
      if (geometry.groups.length) nextGroups.push({ start: first, count: kept.length - first, materialIndex: geometry.groups[nextGroups.length].materialIndex })
    }
    if (kept.length === elementCount) return
    geometry.setIndex(kept)
    if (geometry.groups.length) {
      geometry.clearGroups()
      nextGroups.forEach(group => { if (group.count) geometry.addGroup(group.start, group.count, group.materialIndex) })
    }
    geometry.boundingBox = null
    geometry.boundingSphere = null
    geometry.computeBoundingBox()
  })
  return removed
}

function getWorldBounds (object) {
  const bounds = new Box3()
  object.traverse(child => {
    if (child.geometry) bounds.union(getActiveDrawingGeometryBounds(child.geometry).applyMatrix4(child.matrixWorld))
  })
  return bounds.isEmpty() ? null : bounds
}

function getPlanarSize (bounds) {
  const size = bounds.getSize(new Vector3())
  return { width: size.x, height: size.z }
}

function isTextDescendant (object) {
  for (let parent = object.parent; parent; parent = parent.parent) {
    if (isDrawingTextEntity(parent)) return true
  }
  return false
}

function isUnclassifiedTextMesh (object) {
  if (!object.isMesh || !object.geometry) return false
  if (isImportedTextGlyphMesh(object)) return true
  const position = object.geometry.getAttribute('position')
  const count = position && Math.min(object.geometry.index?.count ?? position.count, object.geometry.drawRange.start + object.geometry.drawRange.count) - object.geometry.drawRange.start
  if (!position || count < MIN_UNCLASSIFIED_TEXT_VERTICES) return false
  const bounds = getWorldBounds(object)
  if (!bounds) return false
  const size = bounds.getSize(new Vector3())
  const largestSize = Math.max(size.x, size.y, size.z)
  if (!(largestSize > 0)) return false

  const tolerance = Math.max(largestSize * 1e-5, 1e-6)
  const planarAxes = ['x', 'y', 'z'].filter(axis => size[axis] > tolerance)
  if (planarAxes.length !== 2) return false
  const smallerPlanarSize = Math.min(size[planarAxes[0]], size[planarAxes[1]])
  const largerPlanarSize = Math.max(size[planarAxes[0]], size[planarAxes[1]])
  return smallerPlanarSize > tolerance &&
    largestSize / smallerPlanarSize < 100 &&
    largerPlanarSize / smallerPlanarSize >= 1.8
}

function getLayerName (object) {
  for (let current = object; current; current = current.parent) {
    const layer = getExplicitDrawingLayerName(current)
    if (layer) return layer
  }
  return ''
}

function getEntityHandle (object) {
  const data = object?.userData
  const handle = data?.handle ?? data?.dwg?.handle ?? data?.extras?.handle
  return typeof handle === 'string' || typeof handle === 'number'
    ? String(handle).trim().toUpperCase()
    : ''
}

function hasCadEntityType (object) {
  for (let current = object; current; current = current.parent) {
    if (getExplicitDrawingEntityType(current)) return true
  }
  return false
}

function haveMatchingTextBounds (first, second, firstBounds = getWorldBounds(first), secondBounds = getWorldBounds(second)) {
  if (!firstBounds || !secondBounds) return false
  const fillSize = secondBounds.getSize(new Vector3())
  const lineSize = firstBounds.getSize(new Vector3())
  const axes = ['x', 'y', 'z']
  const largestSize = Math.max(fillSize.x, fillSize.y, fillSize.z)
  const tolerance = Math.max(largestSize * 1e-5, 1e-6)
  const planarAxes = axes.filter(axis => fillSize[axis] > tolerance)
  if (planarAxes.length !== 2) return false
  const flatAxis = axes.find(axis => !planarAxes.includes(axis))
  if (lineSize[flatAxis] > tolerance ||
    Math.abs(firstBounds.min[flatAxis] - secondBounds.min[flatAxis]) > tolerance) return false

  return planarAxes.every(axis => {
    const overlap = Math.max(0, Math.min(firstBounds.max[axis], secondBounds.max[axis]) - Math.max(firstBounds.min[axis], secondBounds.min[axis]))
    const sizeRatio = lineSize[axis] / fillSize[axis]
    return overlap / fillSize[axis] >= 0.85 && sizeRatio >= 0.85 && sizeRatio <= 1.15
  })
}

function isContainedGlyphLinework (line, fillBounds, lineBounds) {
  const position = line.geometry?.getAttribute?.('position')
  if (!position || position.count < 2) return false
  const axes = ['x', 'y', 'z']
  const fillSize = fillBounds.getSize(new Vector3())
  const lineSize = lineBounds.getSize(new Vector3())
  const largestSize = Math.max(fillSize.x, fillSize.y, fillSize.z)
  const tolerance = Math.max(largestSize * 1e-5, 1e-6)
  const planarAxes = axes.filter(axis => fillSize[axis] > tolerance)
  if (planarAxes.length !== 2) return false

  const flatAxis = axes.find(axis => !planarAxes.includes(axis))
  if (lineSize[flatAxis] > tolerance ||
    Math.abs(lineBounds.min[flatAxis] - fillBounds.min[flatAxis]) > tolerance) return false
  if (!axes.every(axis => lineBounds.min[axis] >= fillBounds.min[axis] - tolerance &&
    lineBounds.max[axis] <= fillBounds.max[axis] + tolerance)) return false

  return planarAxes.every(axis => {
    const sizeRatio = lineSize[axis] / fillSize[axis]
    return sizeRatio > tolerance / fillSize[axis] && sizeRatio <= 0.6
  })
}

function isOverlappingTextOutline (fillBounds, lineBounds) {
  const axes = ['x', 'y', 'z']
  const fillSize = fillBounds.getSize(new Vector3())
  const lineSize = lineBounds.getSize(new Vector3())
  const largestSize = Math.max(fillSize.x, fillSize.y, fillSize.z)
  const tolerance = Math.max(largestSize * 1e-5, 1e-6)
  const planarAxes = axes.filter(axis => fillSize[axis] > tolerance)
  if (planarAxes.length !== 2) return false

  const flatAxis = axes.find(axis => !planarAxes.includes(axis))
  if (lineSize[flatAxis] > tolerance ||
    Math.abs(lineBounds.min[flatAxis] - fillBounds.min[flatAxis]) > tolerance) return false

  const [shortAxis, longAxis] = planarAxes.sort((first, second) => fillSize[first] - fillSize[second])
  const shortOverlap = Math.max(0, Math.min(fillBounds.max[shortAxis], lineBounds.max[shortAxis]) -
    Math.max(fillBounds.min[shortAxis], lineBounds.min[shortAxis]))
  const longOverlap = Math.max(0, Math.min(fillBounds.max[longAxis], lineBounds.max[longAxis]) -
    Math.max(fillBounds.min[longAxis], lineBounds.min[longAxis]))
  return lineSize[shortAxis] / fillSize[shortAxis] >= 0.8 &&
    lineSize[shortAxis] / fillSize[shortAxis] <= 1.15 &&
    shortOverlap / fillSize[shortAxis] >= 0.8 &&
    lineSize[longAxis] / fillSize[longAxis] >= 0.15 &&
    lineSize[longAxis] / fillSize[longAxis] <= 1.15 &&
    longOverlap / fillSize[longAxis] >= 0.5
}

function getSavedEntityKey (object) {
  for (let current = object; current; current = current.parent) {
    if (current.userData?.odaSavedEntityKey) return current.userData.odaSavedEntityKey
  }
  return ''
}

// A horizontal/vertical seam has zero size on one axis, so a bounding-box
// aspect test cannot recognize it. Compare its actual segments with the fill's
// triangle edges instead, including edges split at tessellation junctions.
function getTextFillEdges (entry) {
  if (entry.edges) return entry.edges
  const { fill, bounds } = entry
  const geometry = fill.geometry, position = geometry.getAttribute('position')
  const tolerance = Math.max(bounds.getSize(new Vector3()).length() * 1e-5, 1e-7)
  const key = point => `${Math.round(point.x / tolerance)},${Math.round(point.y / tolerance)},${Math.round(point.z / tolerance)}`
  const pointKeys = new WeakMap()
  const edgeKey = (a, b) => {
    const first = pointKeys.get(a) || key(a), second = pointKeys.get(b) || key(b)
    return first < second ? `${first}|${second}` : `${second}|${first}`
  }
  const edges = [], exact = new Set(), vertices = new Map()
  const pointCache = new Map()
  const pointAt = cursor => {
    const vertex = geometry.index?.getX(cursor) ?? cursor
    if (pointCache.has(vertex)) return pointCache.get(vertex)
    let point = new Vector3().fromBufferAttribute(position, vertex).applyMatrix4(fill.matrixWorld)
    const id = key(point), bucket = vertices.get(id)
    const existing = bucket?.find(candidate => candidate.equals(point))
    if (existing) point = existing
    else if (bucket) bucket.push(point)
    else vertices.set(id, [point])
    pointKeys.set(point, id)
    pointCache.set(vertex, point)
    return point
  }
  const start = geometry.drawRange.start
  const end = Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  for (let cursor = start; cursor + 2 < end; cursor += 3) {
    const points = [pointAt(cursor), pointAt(cursor + 1), pointAt(cursor + 2)]
    // Degenerate faces still carry duplicate POINTs in imported CAD text.
    // Include their vertices before discarding their zero-length face edges.
    const ax = points[1].x - points[0].x, ay = points[1].y - points[0].y, az = points[1].z - points[0].z
    const bx = points[2].x - points[0].x, by = points[2].y - points[0].y, bz = points[2].z - points[0].z
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    if (nx * nx + ny * ny + nz * nz <= tolerance ** 4) continue
    for (let side = 0; side < 3; side++) {
      const a = points[side], b = points[(side + 1) % 3], id = edgeKey(a, b)
      if (!exact.has(id)) { exact.add(id); edges.push([a, b]) }
    }
  }
  entry.edges = { edges, exact, edgeKey, vertices, tolerance }
  return entry.edges
}

function segmentMatchesTextEdge (a, b, entry) {
  // A mixed CAD line can span the entire drawing. Most of its segments are
  // nowhere near this text block; reject those before scanning glyph edges.
  const padding = entry.edgePadding ??= Math.max(entry.bounds.getSize(new Vector3()).length() * 1e-5, 1e-7)
  for (const axis of ['x', 'y', 'z']) {
    if (a[axis] < entry.bounds.min[axis] - padding || a[axis] > entry.bounds.max[axis] + padding ||
      b[axis] < entry.bounds.min[axis] - padding || b[axis] > entry.bounds.max[axis] + padding) return false
  }
  const { edges, exact, edgeKey, tolerance } = getTextFillEdges(entry)
  if (exact.has(edgeKey(a, b))) return true
  const direction = b.clone().sub(a), length = direction.length()
  if (length <= tolerance) return false
  direction.divideScalar(length)
  const intervals = []
  const edgeIndex = entry.edgeIndex ??= createDrawingBoundsIndex(edges.map(([first, second]) => ({
    first, second, bounds: new Box3().setFromPoints([first, second])
  })))
  const segmentBounds = new Box3().setFromPoints([a, b])
  for (const { first, second } of edgeIndex.query(segmentBounds, tolerance)) {
    const p = first.clone().sub(a), q = second.clone().sub(a)
    const from = p.dot(direction), to = q.dot(direction)
    if (Math.max(from, to) < -tolerance || Math.min(from, to) > length + tolerance) continue
    if (p.addScaledVector(direction, -from).lengthSq() > tolerance ** 2 ||
      q.addScaledVector(direction, -to).lengthSq() > tolerance ** 2) continue
    intervals.push([Math.min(from, to), Math.max(from, to)])
  }
  intervals.sort((first, second) => first[0] - second[0])
  let covered = 0
  for (const [from, to] of intervals) {
    if (from > covered + tolerance) return false
    covered = Math.max(covered, to)
    if (covered >= length - tolerance) return true
  }
  return false
}

// Exploded text can give its fill and triangle wireframe different handles.
// Require several distinct, exact mesh edges before treating that unrelated
// line object as an overlay. A nearby CAD line sharing one edge is insufficient.
function hasDuplicateTextEdges (line, entry) {
  if (!entry.glyphLayout && !isDrawingTextEntity(entry.textEntity)) return false
  const geometry = line.geometry, position = geometry?.getAttribute('position')
  if (!position || geometry.groups.length) return false
  const cached = entry.duplicateProof
  if (cached?.line === line && cached.geometry === geometry && cached.index === geometry.index) return cached.result
  const { exact, edgeKey, tolerance } = getTextFillEdges(entry)
  const matched = new Set(), a = new Vector3(), b = new Vector3()
  const start = geometry.drawRange.start
  const end = Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  const step = line.isLineSegments ? 2 : 1
  for (let cursor = start; cursor + 1 < end; cursor += step) {
    a.fromBufferAttribute(position, geometry.index?.getX(cursor) ?? cursor).applyMatrix4(line.matrixWorld)
    b.fromBufferAttribute(position, geometry.index?.getX(cursor + 1) ?? cursor + 1).applyMatrix4(line.matrixWorld)
    // Whole-drawing line buffers mostly contain segments outside this glyph.
    // Reject them before allocating endpoint hash strings for every text fill.
    if (a.x < entry.bounds.min.x - tolerance || a.x > entry.bounds.max.x + tolerance ||
        b.x < entry.bounds.min.x - tolerance || b.x > entry.bounds.max.x + tolerance ||
        a.y < entry.bounds.min.y - tolerance || a.y > entry.bounds.max.y + tolerance ||
        b.y < entry.bounds.min.y - tolerance || b.y > entry.bounds.max.y + tolerance ||
        a.z < entry.bounds.min.z - tolerance || a.z > entry.bounds.max.z + tolerance ||
        b.z < entry.bounds.min.z - tolerance || b.z > entry.bounds.max.z + tolerance) continue
    if (a.distanceToSquared(b) <= tolerance ** 2) continue
    const key = edgeKey(a, b)
    if (exact.has(key)) matched.add(key)
    if (matched.size >= 3) { entry.duplicateProof = { line, geometry, index: geometry.index, result: true }; return true }
  }
  entry.duplicateProof = { line, geometry, index: geometry.index, result: false }
  return false
}

function removeArtifact (object) {
  object.odaMergedRecord?.setVisible(false)
  object.parent?.remove(object)
}

function keepArtifactVertices (object, kept) {
  object.geometry = object.geometry.clone()
  object.geometry.setIndex(kept)
  object.geometry.setDrawRange(0, kept.length)
  object.geometry.boundingBox = null
  object.geometry.boundingSphere = null
  object.geometry.computeBoundingBox()
  object.geometry.computeBoundingSphere()
  if (object.odaMergedRecord) {
    // This filter also runs before export, after batching. Hide the old GPU
    // range and render the surviving geometry from its source node.
    object.odaMergedRecord.setVisible(false)
    object.material = object.odaMergedOriginalMaterial || object.material
    delete object.odaMergedRecord
    delete object.odaMergedOriginalMaterial
    object.visible = true
  }
}

function isTextVertex (point, entry) {
  const padding = entry.edgePadding ??= Math.max(entry.bounds.getSize(new Vector3()).length() * 1e-5, 1e-7)
  if (point.x < entry.bounds.min.x - padding || point.x > entry.bounds.max.x + padding ||
      point.y < entry.bounds.min.y - padding || point.y > entry.bounds.max.y + padding ||
      point.z < entry.bounds.min.z - padding || point.z > entry.bounds.max.z + padding) return false
  const { vertices, tolerance } = getTextFillEdges(entry)
  const cx = Math.round(point.x / tolerance), cy = Math.round(point.y / tolerance), cz = Math.round(point.z / tolerance)
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
    const candidates = vertices.get(`${cx + x},${cy + y},${cz + z}`)
    if (candidates?.some(vertex => vertex.distanceToSquared(point) <= tolerance ** 2)) return true
  }
  return false
}

function stripTextVertexPoints (object, entries) {
  const geometry = object.geometry, position = geometry?.getAttribute('position')
  if (!position || !entries.length || geometry.groups.length) return false
  const kept = [], start = geometry.drawRange.start
  const end = Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  let removed = 0
  const point = new Vector3()
  for (let cursor = start; cursor < end; cursor++) {
    const vertex = geometry.index?.getX(cursor) ?? cursor
    point.fromBufferAttribute(position, vertex).applyMatrix4(object.matrixWorld)
    if (entries.some(entry => isTextVertex(point, entry))) removed++
    else kept.push(vertex)
  }
  if (!removed) return false
  if (kept.length) keepArtifactVertices(object, kept)
  else removeArtifact(object)
  return true
}

function stripTextEdgeSegments (line, entries) {
  if (!entries.length) return false
  const geometry = line.geometry, position = geometry?.getAttribute('position')
  if (!position || geometry.groups.length) return false
  const start = geometry.drawRange.start
  const end = Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  const kept = [], step = line.isLineSegments ? 2 : 1
  let removed = 0
  const a = new Vector3(), b = new Vector3()
  // Mixed block lines can span the whole sheet. Query nearby fills per segment
  // instead of comparing every segment with all text on that CAD layer.
  const fillIndex = entries.length > 12 ? createDrawingBoundsIndex(entries) : null
  const padding = entries.reduce((max, entry) => Math.max(max, entry.edgePadding ??= Math.max(entry.bounds.getSize(new Vector3()).length() * 1e-5, 1e-7)), 0)
  const segmentBounds = new Box3()
  const visit = (first, second) => {
    a.fromBufferAttribute(position, first).applyMatrix4(line.matrixWorld)
    b.fromBufferAttribute(position, second).applyMatrix4(line.matrixWorld)
    const nearby = fillIndex ? fillIndex.query(segmentBounds.setFromPoints([a, b]), padding) : entries
    if (nearby.some(entry => segmentMatchesTextEdge(a, b, entry))) removed++
    else kept.push(first, second)
  }
  for (let cursor = start; cursor + 1 < end; cursor += step) visit(geometry.index?.getX(cursor) ?? cursor, geometry.index?.getX(cursor + 1) ?? cursor + 1)
  if (line.isLineLoop && end - start > 2) visit(geometry.index?.getX(end - 1) ?? end - 1, geometry.index?.getX(start) ?? start)
  if (!removed) return false
  if (!kept.length) removeArtifact(line)
  else {
    // Clone shared glTF accessors before changing just this object's draw list.
    keepArtifactVertices(line, kept)
    line.isLineSegments = true
    line.isLineLoop = false
    line.type = 'LineSegments'
  }
  return true
}

function stripTextOverlappingSegments (line, entries) {
  if (!entries.length) return false
  const geometry = line.geometry, position = geometry?.getAttribute?.('position')
  if (!position || geometry.groups.length) return false
  const interiors = entries.map(({ bounds }) => {
    const size = bounds.getSize(new Vector3())
    const planarAxes = ['x', 'y', 'z'].filter(axis => size[axis] > 1e-6)
    if (planarAxes.length !== 2) return null
    const interior = bounds.clone()
    for (const axis of planarAxes) {
      const tolerance = Math.max(size[axis] * 0.05, 1e-6)
      interior.min[axis] += tolerance
      interior.max[axis] -= tolerance
    }
    return interior.isEmpty() ? null : { bounds: interior, size, planarAxes }
  }).filter(Boolean)
  if (!interiors.length) return false

  const start = geometry.drawRange.start
  const end = Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  const kept = [], step = line.isLineSegments ? 2 : 1
  const a = new Vector3(), b = new Vector3()
  let removed = 0
  const visit = (first, second) => {
    a.fromBufferAttribute(position, first).applyMatrix4(line.matrixWorld)
    b.fromBufferAttribute(position, second).applyMatrix4(line.matrixWorld)
    const segmentBounds = new Box3().setFromPoints([a, b])
    const isContainedGlyphStroke = interiors.some(({ bounds, size, planarAxes }) => {
      if (!bounds.containsPoint(a) || !bounds.containsPoint(b)) return false
      return Math.max(...planarAxes.map(axis => segmentBounds.getSize(new Vector3())[axis] / size[axis])) <= 0.6
    })
    if (isContainedGlyphStroke) removed++
    else kept.push(first, second)
  }
  for (let cursor = start; cursor + 1 < end; cursor += step) {
    visit(geometry.index?.getX(cursor) ?? cursor, geometry.index?.getX(cursor + 1) ?? cursor + 1)
  }
  if (line.isLineLoop && end - start > 2) {
    visit(geometry.index?.getX(end - 1) ?? end - 1, geometry.index?.getX(start) ?? start)
  }
  if (!removed) return false
  if (!kept.length) removeArtifact(line)
  else {
    keepArtifactVertices(line, kept)
    line.isLineSegments = true
    line.isLineLoop = false
    line.type = 'LineSegments'
  }
  return true
}

function * iterateImportedTextOutlines (scene, { preserveNativeSources = false } = {}) {
  scene.updateMatrixWorld(true)
  const fills = new Map()
  const linework = new Set(), pointObjects = []
  scene.traverse(object => {
    if (object.userData?.odaMergedRender) return
    // Native SVG vectors (including copied vectors) are authored CAD geometry.
    // Re-running GLTF outline recovery during export changes their snapshots,
    // so the writer loses the original block/table and rebuilds its fragments.
    if (preserveNativeSources && (object.odaNativeSourceGroup || object.userData?.dwgNativeVector)) return
    if (object.isPoints) pointObjects.push(object)
    if ((object.isLine || object.isLineSegments) && object.material) linework.add(object)
    if (!isDrawingTextEntity(object) && !isUnclassifiedTextMesh(object)) return
    if (object.isMesh && object.material && !fills.has(object)) fills.set(object, object)
    object.traverse(child => {
      if (child !== object && child.isMesh && child.material && !fills.has(child)) fills.set(child, object)
    })
  })

  const textEntityMetadata = new WeakMap()
  const getTextEntityMetadata = textEntity => {
    let metadata = textEntityMetadata.get(textEntity)
    if (!metadata) {
      metadata = {
        handle: getEntityHandle(textEntity),
        savedKey: getSavedEntityKey(textEntity),
        isUnclassifiedText: !['TEXT', 'MTEXT', 'DBTEXT', 'ANNOTATION'].includes(getExplicitDrawingEntityType(textEntity)) &&
          textEntity.userData?.drawType !== 'text' && typeof textEntity.userData?.text !== 'string' && isUnclassifiedTextMesh(textEntity)
      }
      textEntityMetadata.set(textEntity, metadata)
    }
    return metadata
  }
  const fillBounds = [...fills]
    .map(([fill, textEntity]) => ({
      fill,
      textEntity,
      bounds: getWorldBounds(fill),
      layerName: getLayerName(fill),
      glyphLayout: isImportedTextGlyphMesh(fill),
      fillHandle: getEntityHandle(fill),
      savedKey: getSavedEntityKey(fill),
      textEntityMetadata: getTextEntityMetadata(textEntity)
    }))
    .filter(entry => entry.bounds)
  const fillIndex = createDrawingBoundsIndex(fillBounds)
  const queryPadding = fillBounds.reduce((padding, entry) => Math.max(padding, entry.bounds.getSize(new Vector3()).length() * 1e-5), 1e-6)
  const removals = new Set()
  let cleaned = 0
  for (const points of pointObjects) {
    const savedKey = getSavedEntityKey(points), handle = getEntityHandle(points)
    const layerName = getLayerName(points)
    const ownerSet = new Set()
    for (let parent = points.parent; parent; parent = parent.parent) {
      ownerSet.add(parent)
    }
    const pointBounds = getWorldBounds(points)
    if (!pointBounds) continue
    const candidates = fillIndex.query(pointBounds, queryPadding)
    const entries = [...candidates].filter(({ fill, fillHandle, savedKey: fillSavedKey, layerName: fillLayer, glyphLayout, textEntity }) => {
      if (fill.userData?.odaDrawingRole === 'background' || (layerName && fillLayer && layerName !== fillLayer)) return false
      const sameSavedEntity = savedKey && savedKey === fillSavedKey
      const sameHandle = handle && handle === fillHandle
      const sameTextOwner = ownerSet.has(textEntity)
      return sameSavedEntity || sameHandle || sameTextOwner || (glyphLayout && layerName && layerName === fillLayer)
    })
    if (stripTextVertexPoints(points, entries)) cleaned++
    yield
  }
  for (const line of linework) {
    if (line.userData?.odaViewportTextOutline) continue
    const bounds = getWorldBounds(line)
    if (!bounds) continue
    const layerName = getLayerName(line)
    let textOwner = line.parent
    while (textOwner && !isDrawingTextEntity(textOwner)) textOwner = textOwner.parent
    const isTypedSiblingLine = !textOwner && Boolean(getExplicitDrawingEntityType(line)) && Boolean(layerName)
    const lineHandle = getEntityHandle(line)
    const savedKey = getSavedEntityKey(line)
    const lineIsText = !textOwner && isDrawingTextEntity(line)
    const candidates = fillIndex.query(bounds, queryPadding).filter(entry =>
      (textOwner && entry.textEntity === textOwner) ||
      (savedKey && entry.savedKey === savedKey) ||
      (lineHandle && (entry.fillHandle === lineHandle || entry.textEntityMetadata.handle === lineHandle)) ||
      (layerName && entry.layerName === layerName && (entry.glyphLayout || isTypedSiblingLine || lineIsText)) ||
      (!textOwner && entry.textEntityMetadata.isUnclassifiedText))
    const edgeFills = [...candidates].filter(({ fill, textEntity, fillHandle, savedKey: fillSavedKey, bounds: candidateBounds, layerName: fillLayer, glyphLayout }) => {
      if (fill.userData?.odaDrawingRole === 'background' || (layerName && fillLayer && layerName !== fillLayer)) return false
      const sameOwner = textOwner && textOwner === textEntity
      const sameSavedEntity = savedKey && savedKey === fillSavedKey
      const sameHandle = lineHandle && lineHandle === fillHandle
      return (sameOwner || sameSavedEntity || sameHandle || (glyphLayout && layerName && layerName === fillLayer)) && candidateBounds.clone().expandByScalar(1e-6).intersectsBox(bounds)
    })
    const linkedEdgeFills = edgeFills.slice()
    for (const entry of candidates) {
      if (edgeFills.includes(entry) || entry.fill.userData?.odaDrawingRole === 'background' ||
        (layerName && entry.layerName && layerName !== entry.layerName) ||
        !entry.bounds.clone().expandByScalar(1e-6).intersectsBox(bounds)) continue
      if (hasDuplicateTextEdges(line, entry)) edgeFills.push(entry)
    }
    if ([...candidates].some(entry => {
      const { fill, textEntity, fillHandle, savedKey: fillSavedKey, bounds: candidateBounds, layerName: fillLayer, textEntityMetadata } = entry
      const sameTextEntity = textOwner && textOwner === textEntity
      const matchingTypedSibling = isTypedSiblingLine && layerName === fillLayer
      const matchingSavedEntity = savedKey && savedKey === fillSavedKey
      const matchingHandle = lineHandle && (lineHandle === textEntityMetadata.handle || lineHandle === fillHandle)
      const matchingTextSibling = lineIsText && layerName && layerName === fillLayer
      const matchingUnclassifiedTextSibling = !textOwner && textEntityMetadata.isUnclassifiedText && layerName === fillLayer
      if (fill === line || !(sameTextEntity || matchingTypedSibling || matchingSavedEntity || matchingHandle || matchingTextSibling || matchingUnclassifiedTextSibling)) return false
      // One exploded block handle includes its text, leaders and frame. A
      // glyph layout does not make every short line inside its bounds text.
      // Its duplicate edges are removed by geometry matching below instead.
      // Bounding-box containment alone cannot erase a separate CAD entity.
      // Cross-handle duplicates are verified by their actual edges above.
      if (lineHandle && fillHandle && lineHandle !== fillHandle && !sameTextEntity && !matchingSavedEntity) return false
      const tolerance = Math.max(candidateBounds.getSize(new Vector3()).length() * 1e-5, 1e-6)
      if (!candidateBounds.clone().expandByScalar(tolerance).intersectsBox(bounds)) return false
      if (textEntityMetadata.isUnclassifiedText && !sameTextEntity && !matchingSavedEntity && !hasDuplicateTextEdges(line, entry)) return false
      if ((sameTextEntity || matchingSavedEntity || matchingHandle) &&
        isOverlappingTextOutline(candidateBounds, bounds)) return true
      return haveMatchingTextBounds(line, fill, bounds, candidateBounds) ||
        ((sameTextEntity || matchingTypedSibling || matchingSavedEntity || matchingHandle || matchingTextSibling || matchingUnclassifiedTextSibling) &&
          isContainedGlyphLinework(line, candidateBounds, bounds))
    })) {
      removals.add(line)
    } else {
      const removedTextEdges = stripTextEdgeSegments(line, edgeFills)
      const removedTextOverlaps = line.parent && stripTextOverlappingSegments(line, linkedEdgeFills.filter(entry => !entry.textEntityMetadata.isUnclassifiedText))
      if (removedTextEdges || removedTextOverlaps) {
        // Preserve other segments from mixed source entities.
        cleaned++
      }
    }
    yield
  }

  for (const line of removals) { removeArtifact(line); yield }
  return removals.size + cleaned
}

export function removeImportedTextOutlines (scene, options) {
  const work = iterateImportedTextOutlines(scene, options)
  let result = work.next()
  while (!result.done) result = work.next()
  return result.value
}

export async function removeImportedTextOutlinesProgressive (scene) {
  const work = iterateImportedTextOutlines(scene)
  let started = performance.now(), result = work.next()
  while (!result.done) {
    if (performance.now() - started >= 8) {
      await yieldDrawingTask()
      started = performance.now()
    }
    result = work.next()
  }
  return result.value
}

export function prepareViewportTextMeshes (scene) {
  const textMeshes = []
  scene.traverse(object => {
    if (!object.isMesh || !object.geometry ||
      (!isTextDescendant(object) && !isDrawingTextEntity(object) && !isUnclassifiedTextMesh(object))) return
    textMeshes.push(object)
  })

  let prepared = 0
  for (const mesh of textMeshes) {
    // Preserve both material and baked vertex colors. Forcing these meshes to
    // white makes text disappear on its own white background mask.
    mesh.userData.odaTextViewportSource = true
    prepared++
  }
  return prepared
}

function isNearText (bounds, layerName, textRegions) {
  const size = getPlanarSize(bounds)
  const artifactSize = Math.max(size.width, size.height, bounds.max.y - bounds.min.y)
  if (artifactSize === 0) return false

  for (const region of textRegions) {
    if (layerName && region.layerName && layerName !== region.layerName) continue
    if (artifactSize > region.textHeight * MAX_ARTIFACT_SIZE_FACTOR) continue
    const padding = region.textHeight * TEXT_PROXIMITY_FACTOR
    if (bounds.min.x <= region.bounds.max.x + padding &&
      bounds.max.x >= region.bounds.min.x - padding &&
      bounds.min.y <= region.bounds.max.y + padding &&
      bounds.max.y >= region.bounds.min.y - padding &&
      bounds.min.z <= region.bounds.max.z + padding &&
      bounds.max.z >= region.bounds.min.z - padding) return true
  }
  return false
}

export function removeTextAdjacentGeometryArtifacts (scene) {
  scene.updateMatrixWorld(true)
  const textRegions = []
  scene.traverseVisible(object => {
    if (!isDrawingTextEntity(object)) return
    // A glyph layout is enough to remove its matching tessellation edges,
    // but not to erase unrelated small CAD symbols near its whole text block.
    if (object.userData?.odaDrawingRole === 'text' &&
      !['TEXT', 'MTEXT', 'DBTEXT', 'ANNOTATION'].includes(getExplicitDrawingEntityType(object)) &&
      object.userData?.drawType !== 'text' && typeof object.userData?.text !== 'string') return
    const bounds = getWorldBounds(object)
    if (!bounds) return
    const size = getPlanarSize(bounds)
    const textHeight = Math.min(size.width, size.height)
    if (!(textHeight > 0)) return
    // Proximity is a search window, never proof that a nearby CAD primitive
    // is disposable. Only real fill edges can establish a duplicate stroke.
    if (object.isMesh) textRegions.push({ fill: object, textEntity: object, glyphLayout: isImportedTextGlyphMesh(object), bounds, textHeight, layerName: getLayerName(object) })
  })
  if (!textRegions.length) return 0

  const candidates = []
  scene.traverseVisible(object => {
    if (!object.parent || isDrawingTextEntity(object) || isTextDescendant(object)) return
    if (!(object.isLine || object.isLineSegments)) return
    // Size and proximity alone cannot identify a CAD symbol as an artifact.
    if (hasCadEntityType(object)) return
    const bounds = getWorldBounds(object)
    if (bounds) candidates.push({ object, bounds, layerName: getLayerName(object) })
  })

  const regionsByMinX = textRegions.map(region => ({
    ...region,
    minX: region.bounds.min.x - region.textHeight * TEXT_PROXIMITY_FACTOR,
    maxX: region.bounds.max.x + region.textHeight * TEXT_PROXIMITY_FACTOR
  })).sort((first, second) => first.minX - second.minX)
  const regionsByMaxX = [...regionsByMinX].sort((first, second) => first.maxX - second.maxX)
  candidates.sort((first, second) => first.bounds.min.x - second.bounds.min.x)

  const activeRegions = new Set()
  let nextRegion = 0, expiredRegion = 0
  let cleaned = 0
  for (const candidate of candidates) {
    while (nextRegion < regionsByMinX.length && regionsByMinX[nextRegion].minX <= candidate.bounds.max.x) {
      const region = regionsByMinX[nextRegion++]
      if (region.maxX >= candidate.bounds.min.x) activeRegions.add(region)
    }
    while (expiredRegion < regionsByMaxX.length && regionsByMaxX[expiredRegion].maxX < candidate.bounds.min.x) {
      activeRegions.delete(regionsByMaxX[expiredRegion++])
    }
    if (!isNearText(candidate.bounds, candidate.layerName, activeRegions)) continue
    const duplicates = [...activeRegions].filter(region =>
      (!candidate.layerName || !region.layerName || candidate.layerName === region.layerName) &&
      hasDuplicateTextEdges(candidate.object, region))
    if (stripTextEdgeSegments(candidate.object, duplicates)) cleaned++
  }

  return cleaned
}
