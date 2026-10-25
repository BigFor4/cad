// GLTF primitives can index a small glyph in a CAD-wide shared accessor.
// Copy only referenced vertices when building GPU batches, preserving the
// original source geometry and the order of every rendered index.
export function compactDrawingGeometry (geometry, THREE) {
  const position = geometry.getAttribute('position'), index = geometry.index
  if (!position || !index) return geometry
  const vertices = [], remap = new Map(), indices = new Uint32Array(index.count)
  for (let i = 0; i < index.count; i++) {
    const vertex = index.getX(i)
    if (!Number.isInteger(vertex) || vertex < 0 || vertex >= position.count) return geometry
    if (!remap.has(vertex)) { remap.set(vertex, vertices.length); vertices.push(vertex) }
    indices[i] = remap.get(vertex)
  }
  if (vertices.length === position.count) return geometry
  const result = new THREE.BufferGeometry()
  result.name = geometry.name
  result.userData = { ...geometry.userData }
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const array = attribute.isInterleavedBufferAttribute ? attribute.data.array : attribute.array
    const values = new array.constructor(vertices.length * attribute.itemSize)
    for (let i = 0; i < vertices.length; i++) for (let j = 0; j < attribute.itemSize; j++) {
      const offset = attribute.isInterleavedBufferAttribute ? vertices[i] * attribute.data.stride + attribute.offset + j : vertices[i] * attribute.itemSize + j
      values[i * attribute.itemSize + j] = array[offset]
    }
    const compact = new THREE.BufferAttribute(values, attribute.itemSize, attribute.normalized)
    compact.gpuType = attribute.gpuType
    result.setAttribute(name, compact)
  }
  result.setIndex(new THREE.BufferAttribute(indices, 1))
  result.setDrawRange(geometry.drawRange.start, geometry.drawRange.count)
  for (const group of geometry.groups) result.addGroup(group.start, group.count, group.materialIndex)
  return result
}
