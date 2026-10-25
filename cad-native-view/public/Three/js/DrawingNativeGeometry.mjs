import { Box3, BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, Path, Shape, ShapeGeometry, Vector3 } from '../build/three.module.js'
import { nativePolylinePath } from './DrawingNativeCurves.mjs'

const glyphCache = new Map()

// DWG width is a filled ribbon around the centerline, including bulged spans.
// The GLTF exporter sometimes supplies only the two edges of that ribbon.
export function nativeWidePolylineGeometry (polyline) {
  if (!(polyline.width > 0) || polyline.closed || (polyline.points.length !== 2 && !polyline.bulges?.some(Boolean))) return null
  const positions = [], half = polyline.width / 2
  const quad = (a, b, c, d) => positions.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray())
  const normal = new Vector3(...(polyline.normal || [0, 0, 1])).normalize()
  for (let i = 0; i + 1 < polyline.points.length; i++) {
    const a = new Vector3(...polyline.points[i]), b = new Vector3(...polyline.points[i + 1]), bulge = polyline.bulges?.[i] || 0
    if (a.distanceToSquared(b) < 1e-20) continue
    const path = nativePolylinePath({ points: [a.toArray(), b.toArray()], bulges: [bulge], normal: normal.toArray(), width: 0, closed: false })
    if (!path) {
      const offset = normal.clone().cross(b.clone().sub(a)).normalize().multiplyScalar(half)
      quad(a.clone().add(offset), a.clone().sub(offset), b.clone().sub(offset), b.clone().add(offset))
      continue
    }
    const arc = path.arcs[0], radius = arc.u.length(), direction = Math.sign(arc.sweep)
    const edge = (point, side) => arc.center.clone().addScaledVector(point.clone().sub(arc.center), Math.max(0, radius + side * direction * half) / radius)
    for (let j = 0; j + 1 < path.points.length; j++) {
      quad(edge(path.points[j], -1), edge(path.points[j], 1), edge(path.points[j + 1], 1), edge(path.points[j + 1], -1))
    }
  }
  return positions.length ? new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3)).translate(0, 0, -polyline.points[0][2]) : null
}

export function nativeRectangleStroke (polyline) {
  if (!polyline.closed || polyline.points.length !== 4 || !(polyline.width > 0)) return null
  const xs = polyline.points.map(p => p[0]), ys = polyline.points.map(p => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  if (!polyline.points.every(p => (p[0] === x0 || p[0] === x1) && (p[1] === y0 || p[1] === y1))) return null
  const half = polyline.width / 2
  if (x1 - x0 <= polyline.width || y1 - y0 <= polyline.width) return null
  const outer = [[x0-half,y0-half], [x1+half,y0-half], [x1+half,y1+half], [x0-half,y1+half]]
  const inner = [[x0+half,y0+half], [x0+half,y1-half], [x1-half,y1-half], [x1-half,y0+half]]
  const shape = new Shape(outer.map(p => ({ x: p[0], y: p[1] })))
  shape.holes.push(new Path(inner.map(p => ({ x: p[0], y: p[1] }))))
  return new ShapeGeometry(shape)
}

// Vectorize the browser's Arial glyph mask once per distinct linetype text.
// This retains letter counters and exports as real filled glyph contours if
// an edited linetype must fall back to geometry instead of its native entity.
function glyphGeometry (text) {
  if (glyphCache.has(text)) return glyphCache.get(text)
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true })
  context.font = '256px Arial'
  const metrics = context.measureText(text), cap = context.measureText('H').actualBoundingBoxAscent
  const baseline = Math.ceil(metrics.actualBoundingBoxAscent) + 3
  canvas.width = Math.ceil(metrics.width) + 6
  canvas.height = baseline + Math.ceil(metrics.actualBoundingBoxDescent) + 4
  context.font = '256px Arial'; context.fillStyle = '#fff'
  context.fillText(text, 3, baseline)
  const { width, height } = canvas, pixels = context.getImageData(0, 0, width, height).data
  const filled = (x, y) => x >= 0 && y >= 0 && x < width && y < height && pixels[(y * width + x) * 4 + 3] >= 128
  const edges = new Map(), key = (x, y) => y * (width + 1) + x
  const edge = (x, y, a, b) => {
    const start = key(x, y)
    if (!edges.has(start)) edges.set(start, [])
    edges.get(start).push(key(a, b))
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!filled(x, y)) continue
    if (!filled(x, y-1)) edge(x,y,x+1,y)
    if (!filled(x+1, y)) edge(x+1,y,x+1,y+1)
    if (!filled(x, y+1)) edge(x+1,y+1,x,y+1)
    if (!filled(x-1, y)) edge(x,y+1,x,y)
  }
  const loops = []
  while (edges.size) {
    const first = edges.keys().next().value, ids = []
    let current = first
    do {
      ids.push(current)
      const next = edges.get(current)
      if (!next?.length) break
      const end = next.pop()
      if (!next.length) edges.delete(current)
      current = end
    } while (current !== first)
    if (current !== first || ids.length < 4) continue
    const points = ids.map(id => ({ x: (id % (width + 1) - 3) / cap, y: (baseline - Math.floor(id / (width + 1))) / cap }))
    const simplified = points.filter((p, i) => {
      const a = points[(i + points.length - 1) % points.length], b = points[(i + 1) % points.length]
      return Math.abs((p.x-a.x)*(b.y-p.y)-(p.y-a.y)*(b.x-p.x)) > 1e-12
    })
    let area = 0
    simplified.forEach((p, i) => { const b = simplified[(i+1)%simplified.length]; area += p.x*b.y-b.x*p.y })
    loops.push({ points: simplified, area })
  }
  const shapes = loops.filter(loop => loop.area < 0).map(loop => ({ loop, shape: new Shape(loop.points) }))
  const contains = (points, p) => {
    let inside = false
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i], b = points[j]
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) inside = !inside
    }
    return inside
  }
  for (const hole of loops.filter(loop => loop.area > 0)) {
    const owner = shapes.find(({ loop }) => contains(loop.points, hole.points[0]))
    if (owner) owner.shape.holes.push(new Path(hole.points))
  }
  const geometry = new ShapeGeometry(shapes.map(entry => entry.shape))
  geometry.computeBoundingBox()
  glyphCache.set(text, geometry)
  return geometry
}

export function nativeLinetypeLayout (polyline) {
  if (!polyline.pattern || polyline.points.length !== 2 || !(polyline.patternScale > 0)) return null
  const [a, b] = polyline.points, dx = b[0]-a[0], dy = b[1]-a[1], length = Math.hypot(dx,dy)
  const period = polyline.pattern.reduce((sum, dash) => sum + Math.abs(dash.length), 0) * polyline.patternScale
  if (!(period > 0) || length / period > 1000) return null
  const strokes = [], glyphs = [], scale = polyline.patternScale
  for (let start = 0; start < length; start += period) {
    let cursor = start
    for (const dash of polyline.pattern) {
      const end = cursor + Math.abs(dash.length)*scale
      if (dash.length > 0 && cursor < length) strokes.push([cursor, Math.min(end, length)])
      if (dash.text && end + dash.offset[0]*scale < length) glyphs.push({ text: dash.text, x: end + dash.offset[0]*scale, y: dash.offset[1]*scale, height: dash.scale*scale, rotation: dash.rotation })
      cursor = end
    }
  }
  return { strokes, glyphs, direction: [dx/length,dy/length] }
}

export function restoreNativeDrawingGeometry (scene, appearance) {
  if (!appearance?.entries) return
  const sources = new Map()
  scene.traverse(object => {
    if (!object.geometry) return
    const handle = String(object.userData?.handle)
    if (!sources.has(handle)) sources.set(handle, [])
    sources.get(handle).push(object)
  })
  scene.updateMatrixWorld(true)
  const inverse = scene.matrixWorld.clone().invert()
  const records = new Map()
  for (const entry of Object.values(appearance.entries)) {
    if (!records.has(entry.record)) records.set(entry.record, [])
    records.get(entry.record).push(entry)
  }
  // A GLTF primitive of a block carries the insertion handle, so locate its
  // wide child by the transformed ribbon bounds, retaining the other strokes.
  for (const [handle, root] of Object.entries(appearance.entries)) {
    const originals = sources.get(handle)
    if (!root.block || !originals?.length) continue
    const visit = (entry, matrix, stack = new Set()) => {
      if (entry.block && entry.blockTransform && !stack.has(entry.block)) {
        const next = new Set(stack).add(entry.block), transform = matrix.clone().multiply(new Matrix4().fromArray(entry.blockTransform))
        for (const child of records.get(entry.block) || []) visit(child, transform, next)
        return
      }
      if (!entry.polyline || entry.polyline.pattern) return
      const geometry = nativeRectangleStroke(entry.polyline) || nativeWidePolylineGeometry(entry.polyline)
      if (!geometry) return
      geometry.translate(0, 0, entry.polyline.points[0][2])
      const units = entry.polyline.units
      geometry.applyMatrix4(new Matrix4().set(-1/units,0,0,0, 0,0,1/units,0, 0,1/units,0,0, 0,0,0,1).multiply(matrix))
      geometry.computeBoundingBox()
      const expected = geometry.boundingBox, tolerance = Math.max(2e-5, expected.getSize(new Vector3()).length() * 0.002)
      const matches = originals.filter(o => {
        if (!o.parent) return false
        const box = new Box3().setFromObject(o)
        return box.min.distanceTo(expected.min) < tolerance && box.max.distanceTo(expected.max) < tolerance
      })
      // Exporters can combine the dome boundary with the bell stem and other
      // block lines in one primitive. Keep that primitive and add its missing
      // native fill when it contains the ribbon's complete bounds.
      const containing = matches.length ? null : originals.find(o => o.parent && o.isLine && new Box3().setFromObject(o).expandByScalar(tolerance).containsBox(expected))
      const source = matches[0] || containing
      if (!source) { geometry.dispose(); return }
      const parent = source.parent
      geometry.applyMatrix4(parent.matrixWorld.clone().invert())
      const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: source.material?.color || 0xffffff, side: 2, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }))
      mesh.name = containing ? `Native wide polyline ${handle}` : source.name
      mesh.userData = { ...source.userData, nativeWideStroke: true }
      parent.add(mesh)
      for (const original of matches) original.removeFromParent()
    }
    visit(root, new Matrix4())
  }
  for (const [handle, entry] of Object.entries(appearance.entries)) {
    const polyline = entry.polyline || (entry.modelSpace && entry.line?.pattern ? { ...entry.line, width: 0 } : null), originals = sources.get(handle)
    if (!polyline || !originals?.length) continue
    const rectangle = nativeRectangleStroke(polyline)
    const layout = rectangle ? null : nativeLinetypeLayout(polyline)
    const wide = rectangle || (!polyline.pattern ? nativeWidePolylineGeometry(polyline) : null)
    if (!wide && (!layout || (layout.glyphs.length && typeof document === 'undefined'))) continue
    const group = new Group()
    group.name = `Native polyline ${handle}`
    group.userData = { handle, entityType: entry.line ? 'LINE' : 'POLYLINE', nativeWideStroke: Boolean(wide), nativeLinetype: Boolean(layout) }
    // Keep coplanar connection circles and symbol strokes above the fill,
    // including when Loader batches lines before meshes.
    const material = () => new MeshBasicMaterial({ color: 0xffffff, side: 2, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    const place = (geometry, x, y, angle = 0, scale = 1, thin = false) => {
      const mesh = thin ? new LineSegments(geometry, new LineBasicMaterial({ color: 0xffffff, toneMapped: false })) : new Mesh(geometry, material()), units = polyline.units
      const cosine = Math.cos(angle), sine = Math.sin(angle)
      const matrix = new Matrix4().makeBasis(new Vector3(-cosine,0,sine), new Vector3(sine,0,cosine), new Vector3(0,1,0))
      matrix.scale(new Vector3(scale/units,scale/units,scale/units))
      matrix.setPosition(-x/units, polyline.points[0][2]/units, y/units)
      mesh.applyMatrix4(inverse.clone().multiply(matrix))
      mesh.userData = { ...group.userData }
      group.add(mesh)
      return mesh
    }
    if (wide) place(wide, 0, 0)
    else {
      const [a] = polyline.points, [dx,dy] = layout.direction, angle = Math.atan2(dy,dx), half = polyline.width/2
      for (const [start,end] of layout.strokes) {
        const positions = half > 0 ? [start,-half,0,end,-half,0,end,half,0,start,-half,0,end,half,0,start,half,0] : [start,0,0,end,0,0]
        const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions,3))
        place(geometry,a[0],a[1],angle,1,half === 0)
      }
      for (const glyph of layout.glyphs) {
        const geometry = glyphGeometry(glyph.text)
        const length = Math.hypot(polyline.points[1][0]-a[0],polyline.points[1][1]-a[1])
        if (glyph.x + geometry.boundingBox.max.x*glyph.height > length) continue
        const x = a[0]+glyph.x*dx-glyph.y*dy, y = a[1]+glyph.x*dy+glyph.y*dx
        const mesh = place(geometry,x,y,angle+glyph.rotation,glyph.height)
        mesh.name = `Linetype ${glyph.text}`
        Object.assign(mesh.userData, { entityType: 'TEXT', text: glyph.text, textSize: glyph.height/polyline.units, textRotation: (angle+glyph.rotation)*180/Math.PI, odaDrawingRole: 'text' })
      }
    }
    for (const original of originals) original.removeFromParent()
    scene.add(group)
  }
}
