// Batch within intervals separated by CAD masks. Unique order per entity would
// destroy batching on large drawings; merging across a mask hides annotations.
export function applyDrawingRenderOrder (scene, appearance) {
  const groups = new Map()
  scene.traverse(object => {
    const handle = String(object.userData?.dwgNativeSourceHandle || object.userData?.handle || '')
    if (!handle || (!object.isMesh && !object.isLine && !object.isPoints) || object.userData?.odaMergedRender) return
    if (!groups.has(handle)) groups.set(handle, { handle, entry: appearance.entries?.[handle], objects: [], index: groups.size })
    groups.get(handle).objects.push(object)
  })
  const masked = group => group.entry?.type === 'AcDbWipeout' || group.entry?.backgroundFill
  if (![...groups.values()].some(masked)) return
  const ordered = [...groups.values()].sort((a, b) => {
    if (Number.isFinite(a.entry?.drawOrder) && Number.isFinite(b.entry?.drawOrder)) return a.entry.drawOrder - b.entry.drawOrder
    // v1/v2 prepared snapshots can contain reversed iterator order. Their CAD
    // handles retain creation order; compare without rounding 64-bit handles.
    if (/^\d+$/.test(a.handle) && /^\d+$/.test(b.handle)) {
      const x = BigInt(a.handle), y = BigInt(b.handle)
      return x < y ? -1 : x > y ? 1 : 0
    }
    return a.index - b.index
  })
  let interval = 0
  for (const group of ordered) {
    const mask = masked(group), wipeout = group.entry?.type === 'AcDbWipeout'
    const maskOrder = mask ? ++interval * 3 : null
    if (mask) interval++
    for (const object of group.objects) {
      const background = wipeout || object.userData?.odaDrawingRole === 'background'
      const order = mask && background ? maskOrder : interval * 3 + (object.isLine ? 1 : 2)
      object.renderOrder = order
      object.userData.dwgRenderOrder = order
    }
  }
}

export function drawingBatchRenderOrder (object, primitive) {
  return Number.isFinite(object.userData?.dwgRenderOrder) ? object.userData.dwgRenderOrder : primitive === 'line' ? -1 : object.renderOrder
}
