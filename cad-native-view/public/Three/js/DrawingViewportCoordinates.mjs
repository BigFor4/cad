import { Raycaster, Vector2, Vector3 } from '../build/three.module.js'

// All screen coordinates are CSS pixels, including viewport offsets. DPR only
// controls the renderer's backing buffer and must not enter this conversion.
export function createDrawingViewContext ({ camera, viewportRectCss, workPlane, cameraRevision = 0, viewportRevision = 0 }) {
  camera.updateMatrixWorld(true)
  const rect = { left: viewportRectCss.left ?? viewportRectCss.x, top: viewportRectCss.top ?? viewportRectCss.y, width: viewportRectCss.width, height: viewportRectCss.height }
  return { camera, viewportRectCss: rect, workPlane, cameraRevision, viewportRevision }
}

export function projectDrawingWorld (point, view) {
  const { camera, viewportRectCss: rect } = view
  if (!(rect.width > 0 && rect.height > 0)) return null
  camera.updateMatrixWorld(true)
  const projected = new Vector3(point.x, point.y ?? 0, point.z).project(camera)
  if (![projected.x, projected.y, projected.z].every(Number.isFinite) || projected.z < -1 || projected.z > 1) return null
  return { x: rect.left + (projected.x + 1) * rect.width / 2, y: rect.top + (1 - projected.y) * rect.height / 2 }
}

export function screenToDrawingWorld (point, view) {
  const { camera, viewportRectCss: rect, workPlane } = view
  if (!(rect.width > 0 && rect.height > 0) || !workPlane || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
  camera.updateMatrixWorld(true)
  const raycaster = new Raycaster()
  const ndc = new Vector2((point.x - rect.left) * 2 / rect.width - 1, 1 - (point.y - rect.top) * 2 / rect.height)
  if (camera.isPerspectiveCamera) {
    // Derive direction in camera space before adding the large drawing origin.
    // unproject(world) - origin loses precision when CAD coordinates are large.
    raycaster.ray.origin.setFromMatrixPosition(camera.matrixWorld)
    raycaster.ray.direction.set(ndc.x, ndc.y, .5).applyMatrix4(camera.projectionMatrixInverse).transformDirection(camera.matrixWorld)
  } else raycaster.setFromCamera(ndc, camera)
  const result = raycaster.ray.intersectPlane(workPlane, new Vector3())
  return result && result.toArray().every(Number.isFinite) ? result : null
}
