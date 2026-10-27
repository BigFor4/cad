import { Matrix4 } from '../build/three.module.js'
// GLTF glyphs belonging to a complex DWG linetype are a display tessellation,
// not independent text entities. Keep a baseline so the exporter can retain
// their native curve, SHX pattern and ByLayer color when it is unchanged.
function appearance (object) {
  const materials = object.odaMergedOriginalMaterial || object.material
  const colors = object.odaMergedRecord?.renderObject?.geometry?.getAttribute('odaSourceColor')
  const offset = object.odaMergedRecord?.vertexOffset
  return JSON.stringify([
    object.userData?.text, object.userData?.richText, object.userData?.dxfTextLines, object.userData?.textColor, object.userData?.lineColor, object.userData?.layerName, object.userData?.drawingLayerName,
    (Array.isArray(materials) ? materials : [materials]).map(material => [material?.color?.getHex(), material?.vertexColors]),
    colors ? [colors.getX(offset), colors.getY(offset), colors.getZ(offset)] : null
  ])
}

export function captureNativeDrawingSources (scene) {
  scene.updateMatrixWorld(true)
  const groups = new Map()
  scene.traverse(object => {
    if (object.userData?.odaMergedRender || !object.geometry?.getAttribute('position')) return
    const handle = String(object.userData?.dwgNativeSourceHandle ?? object.userData?.handle ?? '').trim()
    if (!/^\d+$/.test(handle)) return
    if (!groups.has(handle)) groups.set(handle, [])
    groups.get(handle).push(object)
  })
  for (const [handle, objects] of groups) {
    const snapshots = objects.map(object => ({
      object, parent: object.parent, geometry: object.geometry,
      attributes: Object.entries(object.geometry.attributes).map(([name, attribute]) => [name, attribute, attribute.version]),
      index: object.geometry.index, indexVersion: object.geometry.index?.version,
      start: object.geometry.drawRange.start, count: object.geometry.drawRange.count,
      matrix: object.matrixWorld.clone(), appearance: appearance(object)
    }))
    const group = { handle, snapshots }
    for (const object of objects) object.odaNativeSourceGroup = group
  }
}

export function getNativeDrawingTransform (objects, { ignoreAppearance = false } = {}) {
  const group = objects[0]?.odaNativeSourceGroup
  if (!group || group.snapshots.length !== objects.length) return null
  const sources = new Set(objects)
  let delta = null
  for (const snapshot of group.snapshots) {
    const object = snapshot.object, geometry = object.geometry
    object.updateWorldMatrix(true, false)
    if (!sources.has(object) || !object.parent || geometry !== snapshot.geometry ||
        geometry.index !== snapshot.index || geometry.index?.version !== snapshot.indexVersion ||
        geometry.drawRange.start !== snapshot.start || geometry.drawRange.count !== snapshot.count || (!ignoreAppearance && appearance(object) !== snapshot.appearance) ||
        snapshot.attributes.some(([name, attribute, version]) => geometry.attributes[name] !== attribute || attribute.version !== version)) return null
    const transform = object.matrixWorld.clone().multiply(snapshot.matrix.clone().invert())
    if (delta && delta.elements.some((value, i) => Math.abs(value-transform.elements[i]) > 1e-8)) return null
    delta = transform
  }
  return { handle: group.handle, delta }
}

export function getUnchangedNativeDrawingHandle (objects) {
  const result = getNativeDrawingTransform(objects)
  const identity = new Matrix4().elements
  return result && result.delta.elements.every((value,i)=>Math.abs(value-identity[i])<1e-8) ? result.handle : null
}
