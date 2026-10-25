import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial } from '../build/three.module.js'

export const PREPARED_SCENE_FORMAT = 'native-scene-v3'
const MAGIC = 'CADSCN01'
const arrays = { Float32Array, Uint16Array, Uint32Array, Uint8Array, Int16Array, Int32Array }
const align = value => Math.ceil(value / 4) * 4

// A binary snapshot of the native SVG vectors, before viewport batching. Keep
// source handles and appearance alongside the buffers so editing/export still
// work. JSON contains descriptors, never millions of numeric vertex values.
export async function encodePreparedDrawing (scene, appearance, snapData = null) {
  const parts = [], materials = [], materialKeys = new Map()
  let byteOffset = 0
  const array = (value, stride = 1) => {
    if (!arrays[value.constructor.name]) throw new Error('Unsupported drawing buffer type.')
    const padding = align(byteOffset) - byteOffset
    if (padding) { parts.push(new Uint8Array(padding)); byteOffset += padding }
    const descriptor = { offset: byteOffset, length: value.length, type: value.constructor.name }
    if (value.BYTES_PER_ELEMENT === 2 || value.BYTES_PER_ELEMENT === 4) {
      // Lossless XOR deltas within each component, followed by byte shuffling,
      // expose repeated coordinate prefixes to gzip without rounding CAD data.
      const width = value.BYTES_PER_ELEMENT, count = value.length
      const words = width === 4 ? new Uint32Array(value.buffer, value.byteOffset, count) : new Uint16Array(value.buffer, value.byteOffset, count)
      const encoded = new Uint8Array(value.byteLength)
      for (let i = 0; i < count; i++) {
        const delta = words[i] ^ (i >= stride ? words[i - stride] : 0)
        for (let byte = 0; byte < width; byte++) encoded[byte * count + i] = delta >>> (byte * 8) & 255
      }
      Object.assign(descriptor, { encoding: 'xor-shuffle-v1', stride })
      parts.push(encoded)
    } else parts.push(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
    byteOffset += value.byteLength
    return descriptor
  }
  const objects = scene.children.map(object => {
    if ((!object.isMesh && !object.isLineSegments) || object.children.length || Array.isArray(object.material)) throw new Error('Unsupported native drawing object.')
    const source = object.material
    const material = { kind: object.isMesh ? 'mesh' : 'line', color: source.color.getHex() }
    for (const property of ['side', 'opacity', 'transparent', 'depthTest', 'depthWrite', 'toneMapped', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'linewidth']) {
      if (source[property] !== undefined) material[property] = source[property]
    }
    const key = JSON.stringify(material)
    if (!materialKeys.has(key)) { materialKeys.set(key, materials.length); materials.push(material) }
    const attributes = {}
    for (const [name, attribute] of Object.entries(object.geometry.attributes)) {
      if (attribute.isInterleavedBufferAttribute) throw new Error('Unsupported interleaved drawing buffer.')
      attributes[name] = { ...array(attribute.array, attribute.itemSize), itemSize: attribute.itemSize, normalized: attribute.normalized }
    }
    object.updateMatrix()
    return { kind: material.kind, name: object.name, userData: object.userData, visible: object.visible, renderOrder: object.renderOrder, layers: object.layers.mask, matrix: object.matrix.toArray(), material: materialKeys.get(key), attributes, index: object.geometry.index ? array(object.geometry.index.array) : null }
  })
  const json = new TextEncoder().encode(JSON.stringify({ format: PREPARED_SCENE_FORMAT, name: scene.name, userData: scene.userData, appearance, snapData, materials, objects }))
  const header = new Uint8Array(12)
  header.set(new TextEncoder().encode(MAGIC))
  new DataView(header.buffer).setUint32(8, json.byteLength, true)
  const blob = new Blob([header, json, new Uint8Array(align(json.byteLength) - json.byteLength), ...parts])
  return new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob()
}

export async function decodePreparedDrawing (compressed) {
  const blob = compressed instanceof Blob ? compressed : new Blob([compressed])
  const buffer = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  if (buffer.byteLength < 12 || new TextDecoder().decode(new Uint8Array(buffer, 0, 8)) !== MAGIC) throw new Error('Invalid prepared drawing header.')
  const jsonLength = new DataView(buffer).getUint32(8, true), start = 12 + align(jsonLength)
  if (start > buffer.byteLength) throw new Error('Invalid prepared drawing metadata.')
  const metadata = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 12, jsonLength)))
  if (![PREPARED_SCENE_FORMAT, 'native-scene-v2', 'native-scene-v1'].includes(metadata.format) || !Array.isArray(metadata.objects) || !Array.isArray(metadata.materials)) throw new Error('Unsupported prepared drawing format.')
  const snapData = metadata.snapData ?? null
  if (snapData !== null) {
    if (snapData.format !== 'native-snap-v1' || !Array.isArray(snapData.entities)) throw new Error('Invalid prepared snap data.')
    for (const entity of snapData.entities) {
      if (typeof entity.sourceId !== 'string' || typeof entity.handle !== 'string' || !Array.isArray(entity.points) || !Array.isArray(entity.segments) || !Array.isArray(entity.circles)) throw new Error('Invalid prepared snap entity.')
      for (const candidate of entity.points) if (!Array.isArray(candidate.point) || candidate.point.length !== 3 || !candidate.point.every(Number.isFinite) || typeof candidate.type !== 'string') throw new Error('Invalid prepared snap point.')
      for (const segment of entity.segments) if (!Array.isArray(segment.start) || !Array.isArray(segment.end) || segment.start.length !== 3 || segment.end.length !== 3 || ![...segment.start, ...segment.end].every(Number.isFinite)) throw new Error('Invalid prepared snap segment.')
      for (const circle of entity.circles) if (!Array.isArray(circle.center) || !Array.isArray(circle.axisX) || !Array.isArray(circle.axisZ) || ![...circle.center, ...circle.axisX, ...circle.axisZ, circle.radiusX, circle.radiusZ, circle.start, circle.sweep].every(Number.isFinite)) throw new Error('Invalid prepared snap circle.')
    }
  }
  const array = descriptor => {
    const Type = arrays[descriptor.type], offset = start + descriptor.offset
    if (typeof Type !== 'function' || !Number.isSafeInteger(offset) || !Number.isSafeInteger(descriptor.length) || descriptor.length < 0 || offset < start || offset % Type.BYTES_PER_ELEMENT || offset + descriptor.length * Type.BYTES_PER_ELEMENT > buffer.byteLength) throw new Error('Invalid prepared drawing buffer.')
    if (descriptor.encoding) {
      const width = Type.BYTES_PER_ELEMENT, count = descriptor.length, stride = descriptor.stride
      if (descriptor.encoding !== 'xor-shuffle-v1' || ![2, 4].includes(width) || !Number.isInteger(stride) || stride < 1 || stride > 16) throw new Error('Invalid prepared drawing encoding.')
      const encoded = new Uint8Array(buffer, offset, count * width).slice()
      const target = width === 4 ? new Uint32Array(buffer, offset, count) : new Uint16Array(buffer, offset, count)
      for (let i = 0; i < count; i++) {
        let delta = 0
        for (let byte = 0; byte < width; byte++) delta |= encoded[byte * count + i] << (byte * 8)
        target[i] = delta ^ (i >= stride ? target[i - stride] : 0)
      }
    }
    return new Type(buffer, offset, descriptor.length)
  }
  const materials = metadata.materials.map(({ kind, ...properties }) => {
    if (kind !== 'mesh' && kind !== 'line') throw new Error('Invalid prepared drawing material.')
    return kind === 'mesh' ? new MeshBasicMaterial(properties) : new LineBasicMaterial(properties)
  })
  const scene = new Group()
  scene.name = metadata.name; scene.userData = metadata.userData
  for (const source of metadata.objects) {
    if (!['mesh', 'line'].includes(source.kind) || !materials[source.material]) throw new Error('Invalid prepared drawing object.')
    const geometry = new BufferGeometry()
    for (const [name, descriptor] of Object.entries(source.attributes)) geometry.setAttribute(name, new BufferAttribute(array(descriptor), descriptor.itemSize, descriptor.normalized))
    if (source.index) geometry.setIndex(new BufferAttribute(array(source.index), 1))
    const object = source.kind === 'mesh' ? new Mesh(geometry, materials[source.material]) : new LineSegments(geometry, materials[source.material])
    object.name = source.name; object.userData = source.userData; object.visible = source.visible
    object.renderOrder = source.renderOrder; object.layers.mask = source.layers
    object.matrix.fromArray(source.matrix).decompose(object.position, object.quaternion, object.scale)
    scene.add(object)
  }
  return { scene, appearance: metadata.appearance, snapData }
}
