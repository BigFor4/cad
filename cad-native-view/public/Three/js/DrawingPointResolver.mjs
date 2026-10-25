import { Vector3 } from '../build/three.module.js'
import { parseDrawingWorldCoordinate } from './DrawingCoordinate.mjs'
import { screenToDrawingWorld } from './DrawingViewportCoordinates.mjs'

// Resolution is side-effect free: the caller owns overlays, preview and history.
// Keyboard input takes precedence over running snaps and constraints.
export function resolveDrawingPoint (input, context) {
  const { view, base = null, geometryRevision = 0 } = context
  const finite = point => point && [point.x, point.y ?? 0, point.z].every(Number.isFinite)
  let rawWorld, world, candidate = null, source
  if (input.kind === 'keyboard') {
    const point = parseDrawingWorldCoordinate(input.raw, base, context.coordinatePolicy)
    if (!finite(point)) return null
    rawWorld = new Vector3(point.x, base?.y ?? 0, point.z)
    world = rawWorld.clone(); source = 'keyboard'
  } else {
    rawWorld = input.world ? new Vector3(input.world.x, input.world.y ?? 0, input.world.z) : screenToDrawingWorld(input, view)
    if (!finite(rawWorld)) return null
    candidate = context.snap?.(rawWorld.clone()) || null
    if (candidate && !finite(candidate.point)) candidate = null
    world = candidate ? new Vector3(candidate.point.x, candidate.point.y ?? 0, candidate.point.z) : rawWorld.clone()
    source = candidate ? 'snap' : 'pointer'
    if (!candidate && base) {
      const dx = world.x - base.x, dz = world.z - base.z
      if (context.ortho) {
        if (Math.abs(dx) >= Math.abs(dz)) world.z = base.z
        else world.x = base.x
      } else if (context.polar) {
        const increment = Math.max(1, Number(context.polarAngle) || 15) * Math.PI / 180
        const angle = Math.round(Math.atan2(dz, dx) / increment) * increment
        const length = Math.hypot(dx, dz)
        world.x = base.x + Math.cos(angle) * length
        world.z = base.z + Math.sin(angle) * length
      }
    }
  }
  return { rawWorld, world, source, candidateId: candidate?.id ?? null, candidateType: candidate?.type ?? null, viewRevision: view ? `${view.cameraRevision}:${view.viewportRevision}` : null, geometryRevision }
}
