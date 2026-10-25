import * as THREE from '../build/three.module.js'
import { restoreCircleBoundaryLineSegments } from './DrawingCircleRecovery.mjs'

self.onmessage = ({ data }) => {
  try {
    const updates = []
    for (let i = 0; i < data.length; i++) {
      const item = data[i]
      const position = new THREE.BufferAttribute(item.positions, 3, item.normalized)
      const geometry = {
        getAttribute: name => name === 'position' ? position : undefined,
        index: item.indices ? new THREE.BufferAttribute(item.indices, 1) : null,
        drawRange: { start: item.start, count: item.count }
      }
      // Fitting needs geometry and topology only, not an Object3D with matrices,
      // quaternion callbacks, event handlers and material state for each item.
      const source = { geometry, isLine: true, isLineSegments: item.segments, isLineLoop: item.loop, userData: {} }
      const result = restoreCircleBoundaryLineSegments(source, THREE)
      if (result) updates.push({ index: i, positions: source.geometry.attributes.position.array, circleCount: result.circles.length })
      if (i % 2048 === 0) self.postMessage({ progress: i, total: data.length })
    }
    self.postMessage({ updates }, updates.map(item => item.positions.buffer))
  } catch (error) { self.postMessage({ error: error.message }) }
}
