import { Box3, BufferAttribute, BufferGeometry, Matrix4, Shape, ShapeGeometry, Vector3 } from '../build/three.module.js'
import { getDrawingLineIndices } from './DrawingLineGeometry.mjs'
import { yieldDrawingTask } from './DrawingYield.mjs'

const TAU = Math.PI * 2
const MAX_STEP = Math.PI / 96
const wrap = angle => ((angle % TAU) + TAU) % TAU

// Sample the DWG definition, rather than rounding the corners of its display
// tessellation. In particular a revision cloud is many independent bulge arcs.
export function nativePolylinePath (polyline) {
  if (!polyline?.bulges?.some(b => b !== 0) || polyline.width !== 0) return null
  const vertices = polyline.points.map(p => new Vector3(...p))
  const normal = new Vector3(...(polyline.normal || [0, 0, 1])).normalize()
  const points = [], arcs = []
  const count = vertices.length - (polyline.closed ? 0 : 1)
  for (let i = 0; i < count; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length], bulge = polyline.bulges[i] || 0
    if (!points.length) points.push(a.clone())
    if (Math.abs(bulge) < 1e-12 || a.distanceToSquared(b) < 1e-20) { points.push(b.clone()); continue }
    const chord = b.clone().sub(a)
    const center = a.clone().add(b).multiplyScalar(0.5).addScaledVector(normal.clone().cross(chord), (1 - bulge * bulge) / (4 * bulge))
    const u = a.clone().sub(center), v = normal.clone().cross(u), sweep = 4 * Math.atan(bulge)
    const arc = { center, u, v, sweep }
    arcs.push(arc)
    const steps = Math.ceil(Math.abs(sweep) / MAX_STEP)
    for (let j = 1; j <= steps; j++) points.push(j === steps ? b.clone() : arcPoint(arc, sweep * j / steps))
  }
  return { points, arcs, closed: polyline.closed, units: polyline.units }
}

function arcPoint (arc, angle) {
  return arc.center.clone().addScaledVector(arc.u, Math.cos(angle)).addScaledVector(arc.v, Math.sin(angle))
}

function circlePath (circle, samplePoints = true) {
  const normal = new Vector3(...circle.normal).normalize()
  const u = new Vector3(...(Math.abs(normal.x) < 0.9 ? [1, 0, 0] : [0, 1, 0]))
  u.addScaledVector(normal, -u.dot(normal)).normalize().multiplyScalar(circle.radius)
  const arc = { center: new Vector3(...circle.center), u, v: normal.clone().cross(u), sweep: TAU }
  return { points: samplePoints ? Array.from({ length: 193 }, (_, i) => arcPoint(arc, i * TAU / 192)) : [], arcs: [arc], closed: true, units: circle.units }
}

function conicPath (entry, samplePoints = true) {
  let arc, units
  if (entry.arc) {
    const source = entry.arc, center = new Vector3(...source.center), u = new Vector3(...source.start).sub(center)
    arc = { center, u, v: new Vector3(...source.normal).normalize().cross(u), sweep: source.sweep }
    units = source.units
  } else if (entry.ellipse) {
    const source = entry.ellipse, u = new Vector3(...source.major), v = new Vector3(...source.minor), angle = source.start
    arc = { center: new Vector3(...source.center), u: u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle)), v: v.clone().multiplyScalar(Math.cos(angle)).addScaledVector(u, -Math.sin(angle)), sweep: source.sweep }
    units = source.units
  } else return null
  const steps = Math.max(1, Math.ceil(Math.abs(arc.sweep) / MAX_STEP))
  return { points: samplePoints ? Array.from({ length: steps + 1 }, (_, i) => arcPoint(arc, i * arc.sweep / steps)) : [], arcs: [arc], closed: Math.abs(arc.sweep) >= TAU - 1e-8, units }
}

export function createNativeCurveReader (appearance) {
  const entries = appearance?.entries || {}, records = new Map()
  for (const [id, entry] of Object.entries(entries)) {
    if (!records.has(entry.record)) records.set(entry.record, [])
    records.get(entry.record).push([id, entry])
  }
  const filled = filledNativeEntries(entries)
  return handle => pathsForEntry(entries[handle], entries, records, filled)
}

export function collectNativeCurvePaths (appearance, handle) {
  return createNativeCurveReader(appearance)(handle)
}

function filledNativeEntries (entries) {
  const filled = new WeakSet()
  for (const candidate of Object.values(entries)) {
    const boundaries = candidate.fillBoundaries
    if (boundaries?.length !== 1) continue
    const entry = entries[boundaries[0]]
    if (entry && entry.record === candidate.record) filled.add(entry)
  }
  return filled
}

function pathsForEntry (root, entries, records, filled, curveMatching = false) {
  const result = []
  const visit = (entry, matrix, stack = new Set()) => {
    if (!entry) return
    if (entry.block && entry.blockTransform && !stack.has(entry.block)) {
      const transform = matrix.clone().multiply(new Matrix4().fromArray(entry.blockTransform))
      const next = new Set(stack).add(entry.block)
      for (const [, child] of records.get(entry.block) || []) visit(child, transform, next)
      return
    }
    const samplePoints = !curveMatching || filled.has(entry)
    const path = entry.circle ? circlePath(entry.circle, samplePoints) : conicPath(entry, samplePoints) || nativePolylinePath(entry.polyline) || (entry.spline ? { ...entry.spline, points: entry.spline.points.map(p => new Vector3(...p)), arcs: [], sampled: true } : entry.line ? { points: entry.line.points.map(p => new Vector3(...p)), arcs: [], units: entry.line.units, straight: true } : null)
    if (!path) return
    const units = path.units || 1
    const world = new Matrix4().set(-1 / units, 0, 0, 0, 0, 0, 1 / units, 0, 0, 1 / units, 0, 0, 0, 0, 0, 1).multiply(matrix)
    path.points.forEach(p => p.applyMatrix4(world))
    for (const arc of path.arcs) {
      const center = arc.center.clone().applyMatrix4(world)
      arc.u.add(arc.center).applyMatrix4(world).sub(center)
      arc.v.add(arc.center).applyMatrix4(world).sub(center)
      arc.center = center
    }
    // Only an associative solid hatch authorizes replacing a filled mesh.
    path.fill = filled.has(entry)
    result.push(path)
  }
  visit(root, new Matrix4())
  return result
}

function angleOnArc (arc, point) {
  const delta = point.clone().sub(arc.center)
  const uu = arc.u.lengthSq(), vv = arc.v.lengthSq(), uv = arc.u.dot(arc.v)
  const determinant = uu * vv - uv * uv
  if (determinant <= 1e-24) return null
  const du = delta.dot(arc.u), dv = delta.dot(arc.v)
  const x = (du * vv - dv * uv) / determinant, y = (dv * uu - du * uv) / determinant
  const radius = Math.sqrt(Math.max(uu, vv)), tolerance = Math.max(radius * 1e-4, 2e-5)
  if (Math.abs(Math.hypot(x, y) - 1) * radius > tolerance || arcPoint(arc, Math.atan2(y, x)).distanceTo(point) > tolerance) return null
  const angle = Math.atan2(y, x)
  let along = arc.sweep < 0 ? wrap(-angle) : wrap(angle)
  // Float32 GLTF vertices can land a few microradians before the exact DWG
  // start. Treat that seam as zero instead of rejecting it as a full turn.
  if (along > TAU - 1e-4) along = 0
  if (Math.abs(arc.sweep) < TAU - 1e-8 && along > Math.abs(arc.sweep) + 1e-4) return null
  return angle
}

// A block can contain thousands of curves. Query their bounds once per chord
// rather than matching every chord against the entire block definition.
const curveIndexes = new WeakMap()
function indexedCurves (paths, first, last) {
  let index = curveIndexes.get(paths)
  if (!index) {
    let order = 0
    const items = paths.flatMap(path => path.arcs.map(arc => {
      const extent = new Vector3(...['x', 'y', 'z'].map(axis => Math.hypot(arc.u[axis], arc.v[axis])))
      return { arc, order: order++, bounds: new Box3(arc.center.clone().sub(extent), arc.center.clone().add(extent)).expandByScalar(Math.max(arc.u.length(), arc.v.length()) * 1e-4 + 2e-5) }
    }).concat(path.sampled || path.straight ? [{ path, order: order++, bounds: new Box3().setFromPoints(path.points).expandByScalar(path.sampled ? 1e-4 : 2e-5) }] : []))
    const build = items => {
      const bounds = new Box3()
      for (const item of items) bounds.union(item.bounds)
      if (items.length <= 12) return { bounds, items }
      const size = bounds.getSize(new Vector3()), axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z'
      items.sort((a,b) => a.bounds.min[axis]+a.bounds.max[axis]-b.bounds.min[axis]-b.bounds.max[axis])
      const middle = Math.floor(items.length / 2)
      return { bounds, children: [build(items.slice(0,middle)),build(items.slice(middle))] }
    }
    index = build(items); curveIndexes.set(paths,index)
  }
  const matches = []
  const visit = node => {
    if (!node.bounds.containsPoint(first) || !node.bounds.containsPoint(last)) return
    if (node.items) {
      for (const item of node.items) if (item.bounds.containsPoint(first) && item.bounds.containsPoint(last)) matches.push(item)
    } else node.children.forEach(visit)
  }
  visit(index)
  matches.sort((a,b)=>a.order-b.order)
  return matches
}

function * restoreNativeCurveLineSteps (object, paths) {
  if (!object.isLine || !object.geometry?.attributes.position || Array.isArray(object.material)) return false
  if (!paths.some(path => path.arcs.length || path.sampled)) return false
  const old = object.geometry, p = old.attributes.position, indices = getDrawingLineIndices(object)
  const inverse = object.matrixWorld.clone().invert(), positions = [], attributes = {}
  for (const [key, attribute] of Object.entries(old.attributes)) if (key !== 'position') attributes[key] = { source: attribute, values: [] }
  let changed = false
  const emit = (point, a, b, t) => {
    positions.push(...point.clone().applyMatrix4(inverse).toArray())
    for (const { source, values } of Object.values(attributes)) for (let k = 0; k < source.itemSize; k++) values.push(source.getComponent(a, k) * (1 - t) + source.getComponent(b, k) * t)
  }
  for (let i = 0; i < indices.length; i += 2) {
    if (i && i % 512 === 0) yield
    const a = indices[i], b = indices[i + 1]
    const first = new Vector3().fromBufferAttribute(p, a).applyMatrix4(object.matrixWorld)
    const last = new Vector3().fromBufferAttribute(p, b).applyMatrix4(object.matrixWorld)
    const candidates = indexedCurves(paths, first, last)
    if (candidates.some(({ path }) => path?.straight && ((first.distanceTo(path.points[0]) < 2e-5 && last.distanceTo(path.points[1]) < 2e-5) || (last.distanceTo(path.points[0]) < 2e-5 && first.distanceTo(path.points[1]) < 2e-5)))) {
      emit(first, a, b, 0); emit(last, a, b, 1); continue
    }
    let match
    for (const { arc } of candidates) {
      if (!arc) continue
      const start = angleOnArc(arc, first), end = angleOnArc(arc, last)
      if (start == null || end == null) continue
      let sweep = end - start
      if (sweep > Math.PI) sweep -= TAU
      if (sweep < -Math.PI) sweep += TAU
      // Preserve diameters, spokes and leaders. A curve must also contain the
      // chord's midpoint angle; two endpoints alone do not define an arc.
      if (Math.abs(sweep) < 1e-7 || Math.abs(sweep) > Math.PI / 2 + 1e-4 || angleOnArc(arc, arcPoint(arc, start + sweep / 2)) == null) continue
      match = { arc, start, sweep }; break
    }
    if (!match) {
      let curve
      for (const { path } of candidates) {
        if (!path?.sampled) continue
        const locate = point => {
          let best = Infinity, parameter = 0
          for (let j = 0; j + 1 < path.points.length; j++) {
            const x = path.points[j], delta = path.points[j + 1].clone().sub(x)
            const t = delta.lengthSq() ? Math.max(0, Math.min(1, point.clone().sub(x).dot(delta) / delta.lengthSq())) : 0
            const distance = x.clone().addScaledVector(delta, t).distanceToSquared(point)
            if (distance < best) { best = distance; parameter = j + t }
          }
          return best <= 1e-8 ? parameter : null
        }
        const start = locate(first), end = locate(last), count = path.points.length - 1
        if (start == null || end == null) continue
        let sweep = end - start
        if (path.closed && sweep > count / 2) sweep -= count
        if (path.closed && sweep < -count / 2) sweep += count
        if (Math.abs(sweep) < 1e-7 || (path.closed && Math.abs(sweep) > count * 0.3)) continue
        curve = { path, start, sweep, count }; break
      }
      if (!curve) { emit(first, a, b, 0); emit(last, a, b, 1); continue }
      changed = true
      const steps = Math.max(1, Math.ceil(Math.abs(curve.sweep)))
      const at = t => {
        let parameter = curve.start + curve.sweep * t
        parameter = curve.path.closed ? ((parameter % curve.count) + curve.count) % curve.count : Math.max(0, Math.min(curve.count, parameter))
        const i = Math.min(curve.count - 1, Math.floor(parameter))
        return curve.path.points[i].clone().lerp(curve.path.points[i + 1], parameter - i)
      }
      for (let j = 0; j < steps; j++) for (const t of [j / steps, (j + 1) / steps]) emit(t === 0 ? first : t === 1 ? last : at(t), a, b, t)
      continue
    }
    changed = true
    const steps = Math.max(1, Math.ceil(Math.abs(match.sweep) / MAX_STEP))
    for (let j = 0; j < steps; j++) for (const t of [j / steps, (j + 1) / steps]) emit(arcPoint(match.arc, match.start + match.sweep * t), a, b, t)
  }
  if (!changed) return false
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  for (const [key, { source, values }] of Object.entries(attributes)) {
    const attribute = new BufferAttribute(new source.array.constructor(values.length), source.itemSize, source.normalized)
    values.forEach((value, i) => attribute.setComponent(Math.floor(i / source.itemSize), i % source.itemSize, value))
    geometry.setAttribute(key, attribute)
  }
  object.geometry = geometry
  object.isLineSegments = true; object.isLineLoop = false; object.type = 'LineSegments'
  Object.assign(object.userData, { importedCurveType: 'NATIVE_CURVES', importedLineStrip: true })
  return true
}

export function restoreNativeCurveLine (object, paths) {
  const steps = restoreNativeCurveLineSteps(object, paths)
  let result
  do { result = steps.next() } while (!result.done)
  return result.value
}

async function restoreNativeCurveLineProgressive (object, paths) {
  const steps = restoreNativeCurveLineSteps(object, paths)
  let result, slice = performance.now()
  do {
    result = steps.next()
    if (!result.done && performance.now() - slice >= 8) {
      await yieldDrawingTask(); slice = performance.now()
    }
  } while (!result.done)
  return result.value
}

const fillPathCache = new WeakMap()
function restoreFill (object, paths) {
  if (!object.isMesh || Array.isArray(object.material) || object.material?.vertexColors) return false
  let fills = fillPathCache.get(paths)
  if (!fills) { fills = paths.filter(p => p.fill && p.closed); fillPathCache.set(paths, fills) }
  if (!fills.length) return false
  const bounds = new Box3().setFromObject(object)
  for (const path of fills) {
    const expected = new Box3().setFromPoints(path.points), tolerance = expected.getSize(new Vector3()).length() * 0.002
    if (bounds.min.distanceTo(expected.min) > tolerance || bounds.max.distanceTo(expected.max) > tolerance) continue
    const origin = path.points[0], u = path.points[1].clone().sub(origin).normalize()
    let normal = new Vector3()
    for (const p of path.points) {
      normal.crossVectors(u, p.clone().sub(origin))
      if (normal.lengthSq() > 1e-12) break
    }
    if (normal.lengthSq() <= 1e-12) continue
    normal.normalize()
    const v = normal.clone().cross(u)
    const shape = new Shape(path.points.map(p => { const d = p.clone().sub(origin); return { x: d.dot(u), y: d.dot(v) } }))
    const transform = object.matrixWorld.clone().invert().multiply(new Matrix4().makeBasis(u, v, normal).setPosition(origin))
    object.geometry = new ShapeGeometry(shape).applyMatrix4(transform)
    object.userData.nativeCurveFill = true
    return true
  }
  return false
}

export function restoreNativeCurveGeometry (scene, appearance) {
  if (!appearance?.entries) return 0
  const records = new Map(), cache = new Map(), filled = filledNativeEntries(appearance.entries)
  for (const [id, entry] of Object.entries(appearance.entries)) {
    if (!records.has(entry.record)) records.set(entry.record, [])
    records.get(entry.record).push([id, entry])
  }
  scene.updateMatrixWorld(true)
  let changed = 0
  scene.traverse(object => {
    if (!object.geometry) return
    const handle = String(object.userData?.handle || '')
    if (!cache.has(handle)) cache.set(handle, pathsForEntry(appearance.entries[handle], appearance.entries, records, filled, true))
    const paths = cache.get(handle)
    if (restoreNativeCurveLine(object, paths) || restoreFill(object, paths)) changed++
  })
  return changed
}

// Large drawings contain tens of thousands of independent native sources.
// Yield between bounded batches so loading controls and browser input respond.
export async function restoreNativeCurveGeometryProgressive (scene, appearance, reportProgress = () => {}) {
  if (!appearance?.entries) return 0
  const records = new Map(), cache = new Map(), filled = filledNativeEntries(appearance.entries)
  for (const [id, entry] of Object.entries(appearance.entries)) {
    if (!records.has(entry.record)) records.set(entry.record, [])
    records.get(entry.record).push([id, entry])
  }
  scene.updateMatrixWorld(true)
  const objects = []
  scene.traverse(object => { if (object.geometry) objects.push(object) })
  const remaining = new Map()
  for (const object of objects) {
    const handle = String(object.userData?.handle || '')
    remaining.set(handle, (remaining.get(handle) || 0) + 1)
  }
  let changed = 0, slice = performance.now()
  for (let index = 0; index < objects.length; index++) {
    const object = objects[index], handle = String(object.userData?.handle || '')
    if (!cache.has(handle)) cache.set(handle, pathsForEntry(appearance.entries[handle], appearance.entries, records, filled, true))
    const paths = cache.get(handle)
    if (await restoreNativeCurveLineProgressive(object, paths) || restoreFill(object, paths)) changed++
    const count = remaining.get(handle) - 1
    if (count) remaining.set(handle, count)
    else { remaining.delete(handle); cache.delete(handle) }
    if (performance.now() - slice >= 8) {
      reportProgress('native-curves-progress', `${index + 1}/${objects.length}`)
      await yieldDrawingTask()
      slice = performance.now()
    }
  }
  return changed
}
