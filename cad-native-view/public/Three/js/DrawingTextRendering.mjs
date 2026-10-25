import { Box3, Vector3 } from '../build/three.module.js'
import { isDrawingTextEntity } from './DrawingLayerMetadata.mjs'

const glyphLayoutCache = new WeakMap()

export function getActiveDrawingGeometryBounds (geometry) {
  const bounds = new Box3(), point = new Vector3()
  const position = geometry?.getAttribute('position')
  if (!position) return bounds
  const start = geometry.drawRange.start
  const end = Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  for (let cursor = start; cursor < end; cursor++) {
    point.fromBufferAttribute(position, geometry.index?.getX(cursor) ?? cursor)
    if ([point.x, point.y, point.z].every(Number.isFinite)) bounds.expandByPoint(point)
  }
  return bounds
}

// Exploded DWG text arrives as opaque HATCH nodes, often with its color on the
// material rather than vertices. Recognize rows of disconnected glyph fills;
// one detailed CAD polygon or a row of triangular symbols is insufficient.
export function isImportedTextGlyphMesh (object) {
  const geometry = object.isMesh && object.geometry
  const position = geometry?.getAttribute('position')
  const start = geometry?.drawRange.start || 0
  const end = position && Math.min(geometry.index?.count ?? position.count, start + geometry.drawRange.count)
  if (!position || end - start < 24 || end - start > 100000) return false
  if (glyphLayoutCache.has(geometry)) return glyphLayoutCache.get(geometry)
  const bounds = getActiveDrawingGeometryBounds(geometry)
  const size = bounds.getSize(new Vector3()), tolerance = Math.max(size.length() * 1e-6, 1e-8)
  const axes = ['x', 'y', 'z'].filter(axis => size[axis] > tolerance).sort((a, b) => size[a] - size[b])
  if (axes.length !== 2) {
    glyphLayoutCache.set(geometry, false)
    return false
  }
  const vertices = new Map(), parents = [], points = []
  const root = index => {
    while (parents[index] !== index) { parents[index] = parents[parents[index]]; index = parents[index] }
    return index
  }
  const point = new Vector3()
  // Indexed glyphs reference the same vertex in many triangles. Cache only
  // within this classification pass so edits cannot leave stale positions.
  const vertexIds = new Map()
  const vertexAt = cursor => {
    const vertex = geometry.index?.getX(cursor) ?? cursor
    if (vertexIds.has(vertex)) return vertexIds.get(vertex)
    point.fromBufferAttribute(position, vertex)
    const key = `${Math.round(point.x / tolerance)},${Math.round(point.y / tolerance)},${Math.round(point.z / tolerance)}`
    if (!vertices.has(key)) {
      const index = points.length
      vertices.set(key, index); parents.push(index); points.push(point.clone())
    }
    const id = vertices.get(key)
    vertexIds.set(vertex, id)
    return id
  }
  for (let cursor = start; cursor + 2 < end; cursor += 3) {
    const a = vertexAt(cursor), b = vertexAt(cursor + 1), c = vertexAt(cursor + 2)
    parents[root(b)] = root(a)
    parents[root(c)] = root(a)
  }
  const components = new Map()
  for (let index = 0; index < points.length; index++) {
    const key = root(index)
    if (!components.has(key)) components.set(key, { bounds: new Box3(), count: 0 })
    const component = components.get(key)
    component.bounds.expandByPoint(points[index]); component.count++
  }
  let glyphs = 0
  for (const component of components.values()) {
    const dimensions = component.bounds.getSize(new Vector3())
    if (component.count >= 4 && dimensions[axes[0]] >= size[axes[0]] * 0.25 &&
      dimensions[axes[1]] <= size[axes[0]] * 2.5) glyphs++
  }
  // A multiline annotation can be square or tall. Its letter height comes
  // from the connected glyphs, not the height of the entire text block.
  const rowsOfGlyphs = axes.some(vertical => {
    const horizontal = axes.find(axis => axis !== vertical)
    const candidates = [...components.values()].filter(component => {
      const dimensions = component.bounds.getSize(new Vector3())
      return component.count >= 4 && dimensions[vertical] > tolerance &&
        dimensions[horizontal] >= dimensions[vertical] * 0.04 &&
        dimensions[horizontal] <= dimensions[vertical] * 2.5
    })
    if (candidates.length < 3) return false
    const heights = candidates.map(component => component.bounds.max[vertical] - component.bounds.min[vertical]).sort((a, b) => a - b)
    const height = heights[Math.floor(heights.length / 2)]
    const letters = candidates.filter(component => {
      const value = component.bounds.max[vertical] - component.bounds.min[vertical]
      return value >= height * 0.7 && value <= height * 1.3
    }).sort((a, b) => a.bounds.min[vertical] - b.bounds.min[vertical])
    for (let start = 0; start < letters.length;) {
      let end = start + 1
      while (end < letters.length && letters[end].bounds.min[vertical] - letters[start].bounds.min[vertical] <= height * 0.2) end++
      const row = letters.slice(start, end).sort((a, b) => a.bounds.min[horizontal] - b.bounds.min[horizontal])
      if (row.length >= 3 && row.some(component => component.count >= 8) &&
        new Set(row.map(component => component.count)).size >= 2 &&
        row.every((component, index) => index === 0 || component.bounds.min[horizontal] >= row[index - 1].bounds.max[horizontal] - tolerance)) return true
      start = end
    }
    return false
  })
  const result = (size[axes[1]] / size[axes[0]] >= 1.8 && glyphs >= 3) || rowsOfGlyphs
  glyphLayoutCache.set(geometry, result)
  return result
}

export function isRectangularDrawingFill (object) {
  const geometry = object.geometry
  const position = geometry?.getAttribute('position')
  if (!object.isMesh || !position) return false
  const vertices = new Set()
  const count = geometry.index?.count ?? position.count
  for (let cursor = 0; cursor < count; cursor++) vertices.add(geometry.index?.getX(cursor) ?? cursor)
  const bounds = new Box3()
  const point = new Vector3()
  for (const vertex of vertices) bounds.expandByPoint(point.fromBufferAttribute(position, vertex))
  const size = bounds.getSize(new Vector3())
  const tolerance = Math.max(size.length() * 1e-6, 1e-8)
  const axes = ['x', 'y', 'z'].filter(axis => size[axis] > tolerance)
  if (axes.length !== 2) return false
  const corners = new Set()
  for (const vertex of vertices) {
    point.fromBufferAttribute(position, vertex)
    const corner = []
    for (const axis of axes) {
      if (Math.abs(point[axis] - bounds.min[axis]) <= tolerance) corner.push(0)
      else if (Math.abs(point[axis] - bounds.max[axis]) <= tolerance) corner.push(1)
      else return false
    }
    corners.add(corner.join(''))
  }
  return corners.size === 4
}

export function prepareImportedTextRendering (scene) {
  scene.updateMatrixWorld(true)
  const groups = new Map()
  scene.traverse(object => {
    if (!object.isMesh || !object.geometry?.getAttribute('position')) return
    let text = null, identity = ''
    for (let current = object; current && current !== scene; current = current.parent) {
      if (isDrawingTextEntity(current)) text = current
      identity ||= current.userData?.odaSavedEntityKey || current.userData?.handle || ''
    }
    if (!text && isImportedTextGlyphMesh(object)) text = object
    const key = identity || text
    if (!key) return
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ object, text, rectangle: isRectangularDrawingFill(object), bounds: getActiveDrawingGeometryBounds(object.geometry).applyMatrix4(object.matrixWorld) })
  })
  for (const entries of groups.values()) {
    const backgrounds = entries.filter(entry => entry.rectangle)
    for (const entry of entries) {
      if (entry.rectangle) continue
      // Saved glyphs are HATCHes, so MTEXT metadata is no longer available.
      // Their original block still links the glyphs to the enclosing mask.
      const mask = backgrounds.find(background => background.bounds.clone().expandByScalar(1e-6).containsBox(entry.bounds))
      const dimensions = entry.bounds.getSize(new Vector3()).toArray().filter(value => value > 1e-6).sort((a, b) => a - b)
      const resemblesGlyphs = dimensions.length === 2 && dimensions[1] / dimensions[0] >= 2 && entry.object.geometry.getAttribute('position').count >= 24
      if (!entry.text && !(mask && resemblesGlyphs)) continue
      entry.object.userData.odaDrawingRole = 'text'
      entry.object.geometry.boundingBox = getActiveDrawingGeometryBounds(entry.object.geometry)
      entry.object.renderOrder = Math.max(entry.object.renderOrder, 1)
      const wasArray = Array.isArray(entry.object.material)
      const materials = wasArray ? entry.object.material : [entry.object.material]
      const prepared = materials.map(material => {
        const copy = material.clone()
        copy.polygonOffset = true
        copy.polygonOffsetFactor = -1
        copy.polygonOffsetUnits = -1
        return copy
      })
      entry.object.material = wasArray ? prepared : prepared[0]
      if (mask) mask.object.userData.odaDrawingRole = 'background'
    }
  }
}
