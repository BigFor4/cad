export function captureDrawingVisibilityState (scene) {
  const state = []
  scene?.traverse(object => state.push(Object.freeze([object, object.odaMergedRecord ? object.odaMergedRecord.visible : object.visible !== false])))
  // Vue 2 must not observe the referenced Three.js scene through these tuples.
  return Object.freeze(state)
}

export function expandDrawingIsolationTargets (targets) {
  const selected = new Set()
  for (const root of targets) root?.traverse?.(object => {
    if (!object.userData?.odaMergedRender && (object.isMesh || object.isLine || object.isPoints || object.isSprite)) selected.add(object)
  })
  return selected
}

// A tree row may own batched descendants: hiding only the parent does not
// update source records whose GPU batches live elsewhere in the model.
export function expandDrawingVisibilityTargets (targets) {
  const objects = new Set()
  for (const root of targets) root?.traverse?.(object => {
    if (!object.userData?.odaMergedRender) objects.add(object)
  })
  return [...objects]
}

export function expandDrawingEntityVisibilityTargets (scene, targets) {
  const expanded = new Set(expandDrawingVisibilityTargets(targets))
  const identities = new Map()
  const identity = object => {
    for (let current = object; current && current !== scene; current = current.parent) {
      const data = current.userData || {}
      for (const key of ['drawingEntityId', 'odaSavedEntityKey', 'dwgNativeSourceHandle', 'handle']) {
        const value = data[key] ?? data.extras?.[key]
        if (value != null && String(value).trim()) return `${key}:${String(value).trim().toUpperCase()}`
      }
    }
    return null
  }
  const scopeOf = object => {
    let scope = object
    while (scope.parent && scope.parent !== scene) scope = scope.parent
    return scope
  }
  for (const object of expanded) {
    const key = identity(object)
    if (!key) continue
    const scope = scopeOf(object)
    if (!identities.has(scope)) identities.set(scope, new Set())
    identities.get(scope).add(key)
  }
  for (const [scope, keys] of identities) scope.traverse(object => {
    if (!object.userData?.odaMergedRender && object.geometry && keys.has(identity(object))) expanded.add(object)
  })
  return [...expanded]
}
