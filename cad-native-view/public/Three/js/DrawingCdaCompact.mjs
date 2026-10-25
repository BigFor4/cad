export function getGltfDrawingHandles (buffer) {
  const text = typeof buffer === 'string' ? buffer : new TextDecoder().decode(buffer)
  const handles = new Set()
  for (const match of text.matchAll(/"handle"\s*:\s*("(?:\\.|[^"\\])*"|-?\d+)/g)) {
    handles.add(String(JSON.parse(match[1])).trim().split(':').pop().toUpperCase())
  }
  return handles
}

// Retain every drawable handle and its semantic ancestors. Property trees can
// contain millions of definition nodes with no counterpart in this GLTF model.
export function compactDrawingCdaTree (tree, handles) {
  if (!Array.isArray(tree) || !handles.size) return tree
  const roots = [], stack = []
  for (let i = tree.length - 1; i >= 0; i--) stack.push({ node: tree[i], output: roots, visited: false })
  while (stack.length) {
    const task = stack.pop(), node = task.node
    if (!node || typeof node !== 'object') continue
    if (task.visited) {
      if (task.children.length || handles.has(String(node.handle ?? '').trim().split(':').pop().toUpperCase())) {
        task.output.push({ handle: node.handle, name: node.name, children: task.children })
      }
      continue
    }
    const children = []
    stack.push({ ...task, visited: true, children })
    for (let i = (node.children?.length || 0) - 1; i >= 0; i--) {
      stack.push({ node: node.children[i], output: children, visited: false })
    }
  }
  return roots
}
