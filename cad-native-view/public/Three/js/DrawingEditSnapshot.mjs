// Selecting one imported group can cover more geometry than selecting hundreds
// of individual entities. Bound the walk; no geometry or scene copies are needed.
export function isBulkDrawingEditSnapshot (targets, limit = 128) {
  if (targets.length > limit) return true
  const pending = targets.slice(), visited = new Set()
  while (pending.length) {
    const object = pending.pop()
    if (!object || visited.has(object)) continue
    visited.add(object)
    if (visited.size > limit) return true
    for (const child of object.children || []) pending.push(child)
  }
  return false
}

export function dispatchDrawingEditChanges (signals, roots) {
  if (!roots.length) return
  if (signals.objectsChanged?.dispatch) {
    signals.objectsChanged.dispatch(roots)
    signals.objectChanged.dispatch(roots[0])
  } else {
    for (const root of roots) signals.objectChanged.dispatch(root)
  }
}

export function shouldCloneDrawingEditGeometry (object, bulkTransform) {
  return Boolean(object.geometry && (object.userData?.editData || (!bulkTransform && !object.userData?.dwgNativeVector)))
}

// Completed gizmo drags are history commands. Cancel must not resurrect a
// pre-command transform after the user has already undone/redone that command.
export function rebaseDrawingTransformSnapshot (snapshot, entries) {
  const changed = new Set(entries.map(entry => entry.object))
  for (const root of snapshot || []) for (const state of root.objects) {
    if (!changed.has(state.object)) continue
    state.position.copy(state.object.position)
    state.quaternion.copy(state.object.quaternion)
    state.scale.copy(state.object.scale)
  }
}
