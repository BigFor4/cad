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

import * as THREE from '../build/three.module.js'
import { yieldDrawingTask } from './DrawingYield.mjs'

// IndexedDB preserves typed arrays. Three's JSON format expands every vertex
// into JS numbers; keep exact binary attributes and shared resources instead.
const TYPES = new Set(['Scene', 'Group', 'Object3D', 'Mesh', 'Line', 'LineSegments', 'LineLoop', 'Points'])
const MATH_TYPES = ['Vector2','Vector3','Vector4','Quaternion','Euler','Matrix3','Matrix4','Color']
function copyMetadata (value, revive = false) {
  if (!value || typeof value !== 'object') return value
  if (revive && MATH_TYPES.includes(value.__odaMath)) return new THREE[value.__odaMath]().fromArray(value.values)
  const type = MATH_TYPES.find(type => value[`is${type}`])
  if (!revive && type) return { __odaMath: type, values: value.toArray() }
  if (ArrayBuffer.isView(value)) return value.slice()
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) throw new Error('Unsupported drawing metadata')
  return Array.isArray(value) ? value.map(item => copyMetadata(item,revive)) : Object.fromEntries(Object.entries(value).map(([key,item]) => [key,copyMetadata(item,revive)]))
}
export function packDrawingScene (root) {
  const nodes = [], geometries = [], materials = [], geometryIds = new Map(), materialIds = new Map()
  let bytes = 0, attributeSerial = 0
  const attributeCache = new WeakMap(), arrays = new WeakMap()
  const attribute = source => {
    if (attributeCache.has(source)) return attributeCache.get(source)
    let array = source.array
    if (!source.isInterleavedBufferAttribute) {
      if (!arrays.has(array)) { arrays.set(array, array.slice()); bytes += array.byteLength }
      array = arrays.get(array)
    }
    if (source.isInterleavedBufferAttribute) {
      array = new source.data.array.constructor(source.count * source.itemSize)
      for (let i = 0; i < source.count; i++) for (let k = 0; k < source.itemSize; k++) array[i * source.itemSize + k] = source.data.array[i * source.data.stride + source.offset + k]
    }
    if (source.isInterleavedBufferAttribute) bytes += array.byteLength
    const result = { id: attributeSerial++, array, itemSize: source.itemSize, normalized: source.normalized, type: source.isFloat16BufferAttribute ? 'Float16BufferAttribute' : 'BufferAttribute', gpuType: source.gpuType, usage: source.usage }
    attributeCache.set(source, result)
    return result
  }
  const geometry = source => {
    if (geometryIds.has(source)) return geometryIds.get(source)
    if (source.isInstancedBufferGeometry || Object.keys(source.morphAttributes).length) throw new Error('Animated geometry cannot be cached')
    const id = geometries.length
    geometryIds.set(source, id)
    geometries.push({ attributes: Object.fromEntries(Object.entries(source.attributes).map(([key, value]) => [key, attribute(value)])), index: source.index ? attribute(source.index) : null, groups: structuredClone(source.groups), drawRange: {...source.drawRange}, userData: copyMetadata(source.userData) })
    return id
  }
  const material = source => {
    if (Array.isArray(source)) return source.map(material)
    if (materialIds.has(source)) return materialIds.get(source)
    // Textured/animated imports keep using their ordinary GLTF path.
    if (Object.values(source).some(value => value?.isTexture) || source.isShaderMaterial) throw new Error('Textured materials cannot be cached')
    const id = materials.length
    materialIds.set(source, id)
    materials.push(source.toJSON())
    return id
  }
  const visit = (object, parent) => {
    if (!TYPES.has(object.type) || object.animations?.length || object.isInstancedMesh || object.isSkinnedMesh) throw new Error(`Unsupported drawing node: ${object.type}`)
    const id = nodes.length
    nodes.push({ parent, type: object.type, name: object.name, userData: copyMetadata(object.userData), position: object.position.toArray(), quaternion: object.quaternion.toArray(), scale: object.scale.toArray(), matrix: object.matrix.toArray(), matrixAutoUpdate: object.matrixAutoUpdate, visible: object.visible, renderOrder: object.renderOrder, layers: object.layers.mask, frustumCulled: object.frustumCulled, castShadow: object.castShadow, receiveShadow: object.receiveShadow, geometry: object.geometry ? geometry(object.geometry) : null, material: object.material ? material(object.material) : null })
    for (const child of object.children) visit(child, id)
  }
  try { visit(root, -1) } catch (error) {
    if (typeof window !== 'undefined' && /odaPerf=1/.test(window.location.search)) console.warn('[ODA prepared cache]', error.message)
    return null
  }
  return { schema: 2, nodes, geometries, materials, bytes: bytes + nodes.length * 700 + materials.length * 2048 }
}

export async function unpackDrawingScene (snapshot, signal) {
  if (snapshot?.schema !== 2 || !snapshot.nodes?.length) throw new Error('Invalid prepared drawing')
  const check = () => { if (signal?.aborted) throw new DOMException('Drawing load cancelled', 'AbortError') }
  const attributeCache = new Map()
  const attribute = data => {
    if (attributeCache.has(data.id)) return attributeCache.get(data.id)
    const value = new THREE[data.type](data.array, data.itemSize, data.normalized)
    value.gpuType = data.gpuType
    value.setUsage(data.usage)
    attributeCache.set(data.id,value)
    return value
  }
  const geometries = [], materials = [], nodes = []
  let slice = performance.now()
  const pause = async () => {
    check()
    if (performance.now() - slice > 8) { await yieldDrawingTask(); slice = performance.now() }
  }
  for (const data of snapshot.geometries) {
    const value = new THREE.BufferGeometry()
    for (const [key, source] of Object.entries(data.attributes)) value.setAttribute(key, attribute(source))
    if (data.index) value.setIndex(attribute(data.index))
    value.groups = data.groups
    value.drawRange = data.drawRange
    value.userData = copyMetadata(data.userData,true)
    geometries.push(value)
    await pause()
  }
  const loader = new THREE.MaterialLoader()
  for (const data of snapshot.materials) materials.push(loader.parse(data))
  const material = id => Array.isArray(id) ? id.map(material) : materials[id]
  for (const data of snapshot.nodes) {
    check()
    const value = data.geometry !== null ? new THREE[data.type](geometries[data.geometry], material(data.material)) : new THREE[data.type]()
    value.name = data.name
    value.userData = copyMetadata(data.userData,true)
    value.position.fromArray(data.position); value.quaternion.fromArray(data.quaternion); value.scale.fromArray(data.scale)
    value.matrix.fromArray(data.matrix); value.matrixAutoUpdate = data.matrixAutoUpdate
    for (const key of ['visible', 'renderOrder', 'frustumCulled', 'castShadow', 'receiveShadow']) value[key] = data[key]
    value.layers.mask = data.layers
    if (data.geometry !== null) value.geometry = geometries[data.geometry]
    if (data.material !== null) value.material = material(data.material)
    nodes.push(value)
    if (data.parent >= 0) nodes[data.parent].add(value)
    if (nodes.length % 128 === 0) await pause()
  }
  nodes[0].updateMatrixWorld(true)
  return nodes[0]
}
