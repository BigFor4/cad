import { compactDrawingCdaTree, getGltfDrawingHandles } from './DrawingCdaCompact.mjs'
self.onmessage = ({ data }) => {
  try {
    const handles = getGltfDrawingHandles(data.gltfBuffer)
    const tree = JSON.parse(new TextDecoder().decode(data.cdaBuffer))
    self.postMessage({ tree: compactDrawingCdaTree(tree, handles) })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
