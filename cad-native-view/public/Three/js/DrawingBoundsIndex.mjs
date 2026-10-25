// Immutable bounds hierarchy. Each query visits only intersecting branches;
// entries keep their original identity and exact geometry checks remain final.
export function createDrawingBoundsIndex (entries) {
  const build = items => {
    if (!items.length) return null
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (const item of items) for (let axis = 0; axis < 3; axis++) {
      const key = ['x', 'y', 'z'][axis]
      min[axis] = Math.min(min[axis], item.bounds.min[key])
      max[axis] = Math.max(max[axis], item.bounds.max[key])
    }
    if (items.length <= 12) return { min, max, items }
    let axis = 0
    for (let i = 1; i < 3; i++) if (max[i] - min[i] > max[axis] - min[axis]) axis = i
    const key = ['x', 'y', 'z'][axis]
    items.sort((a, b) => (a.bounds.min[key] + a.bounds.max[key]) - (b.bounds.min[key] + b.bounds.max[key]))
    const mid = Math.floor(items.length / 2)
    return { min, max, left: build(items.slice(0, mid)), right: build(items.slice(mid)) }
  }
  const root = build(entries.slice())
  return {
    query (bounds, padding = 0, stats) {
      const result = [], stack = root ? [root] : []
      const overlaps = (min, max) => ['x', 'y', 'z'].every((key, axis) => min[axis] <= bounds.max[key] + padding && max[axis] >= bounds.min[key] - padding)
      while (stack.length) {
        const node = stack.pop()
        if (stats) stats.visited = (stats.visited || 0) + 1
        if (!overlaps(node.min, node.max)) continue
        if (node.items) {
          for (const item of node.items) {
            if (stats) stats.tested = (stats.tested || 0) + 1
            const b = item.bounds
            if (b.min.x <= bounds.max.x + padding && b.max.x >= bounds.min.x - padding &&
                b.min.y <= bounds.max.y + padding && b.max.y >= bounds.min.y - padding &&
                b.min.z <= bounds.max.z + padding && b.max.z >= bounds.min.z - padding) result.push(item)
          }
        } else stack.push(node.left, node.right)
      }
      return result
    }
  }
}
