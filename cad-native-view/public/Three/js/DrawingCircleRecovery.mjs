import { getDrawingLineIndices } from './DrawingLineGeometry.mjs'

export function restoreCircleBoundaryLineSegments (object, THREE) {
  const geometry = object?.geometry
  const position = geometry?.getAttribute?.('position')
  if ((!object?.isLine && !object?.isLineSegments) || !position) return null
  const count = geometry.index?.count ?? position.count
  if (count < 6 || count > 512) return null
  const indices = getDrawingLineIndices(object)
  const points = indices.map(index => new THREE.Vector3().fromBufferAttribute(position, index))
  const bounds = new THREE.Box3().setFromPoints(points)
  const size = bounds.getSize(new THREE.Vector3()).toArray()
  const largest = Math.max(...size), flatAxis = size.indexOf(Math.min(...size))
  if (!(largest > 1e-8) || size[flatAxis] > Math.max(largest * 1e-4, 1e-7)) return null
  const axes = [0, 1, 2].filter(axis => axis !== flatAxis)
  const tolerance = Math.max(largest * 1e-6, 1e-8)
  const nodes = [], lookup = new Map(), edges = []
  const nodeAt = point => {
    const key = point.toArray().map(value => Math.round(value / tolerance)).join(',')
    if (!lookup.has(key)) {
      lookup.set(key, nodes.length)
      nodes.push({ point, neighbors: new Set() })
    }
    return lookup.get(key)
  }
  for (let i = 0; i + 1 < points.length; i += 2) {
    const a = nodeAt(points[i]), b = nodeAt(points[i + 1])
    if (a === b) continue
    edges.push({ a, b, points: [points[i], points[i + 1]] })
    nodes[a].neighbors.add(b); nodes[b].neighbors.add(a)
  }
  // Most CAD primitives are open chains or independent hatch strokes. Peel
  // them once, before fitting any triples, rather than repeatedly fitting
  // circles to endpoints which cannot participate in a closed contour.
  const core = new Set(nodes.map((node, id) => id))
  const coreDegrees = nodes.map(node => node.neighbors.size)
  const open = nodes.map((node, id) => id).filter(id => coreDegrees[id] < 2)
  for (let cursor = 0; cursor < open.length; cursor++) {
    const id = open[cursor]
    if (!core.delete(id)) continue
    for (const next of nodes[id].neighbors) {
      if (core.has(next) && --coreDegrees[next] < 2) open.push(next)
    }
  }
  if (core.size < 6) return null
  const coord = (id, axis) => nodes[id].point.getComponent(axes[axis])
  const edgeKey = (a, b) => a < b ? a + ',' + b : b + ',' + a
  const edgeLookup = new Map()
  edges.forEach((edge, i) => {
    const key = edgeKey(edge.a, edge.b)
    if (!edgeLookup.has(key)) edgeLookup.set(key, [])
    edgeLookup.get(key).push(i)
  })
  const circles = [], consumed = new Set(), visited = new Set()
  const ordered = nodes.map((node, id) => [...node.neighbors].filter(next => core.has(next))
    .sort((a, b) => Math.atan2(coord(a, 1) - coord(id, 1), coord(a, 0) - coord(id, 0)) -
      Math.atan2(coord(b, 1) - coord(id, 1), coord(b, 0) - coord(id, 0))))
  // Follow actual directed edges around each planar face. Each half-edge is
  // visited once. Disconnected rings remain independent; hatch clouds cannot
  // supply imaginary edges, and dense linework no longer triggers N² fits.
  for (const first of core) for (const second of ordered[first]) {
    if (visited.has(first + ',' + second)) continue
    const ring = [], boundary = []
    let from = first, to = second, closed = false
    while (!visited.has(from + ',' + to)) {
      visited.add(from + ',' + to)
      ring.push(from)
      boundary.push(...edgeLookup.get(edgeKey(from, to)))
      const neighbors = ordered[to], previous = neighbors.indexOf(from)
      const next = neighbors[(previous + neighbors.length - 1) % neighbors.length]
      from = to; to = next
      if (from === first && to === second) { closed = true; break }
    }
    if (!closed || ring.length < 6 || new Set(ring).size !== ring.length || boundary.some(edge => consumed.has(edge))) continue
    const origin = ring[0], a = ring[Math.floor(ring.length / 3)], c = ring[Math.floor(ring.length * 2 / 3)]
    const ax = coord(a, 0) - coord(origin, 0), ay = coord(a, 1) - coord(origin, 1)
    const cx = coord(c, 0) - coord(origin, 0), cy = coord(c, 1) - coord(origin, 1)
    const determinant = 2 * (ax * cy - ay * cx)
    if (Math.abs(determinant) <= tolerance * tolerance) continue
    const a2 = ax * ax + ay * ay, c2 = cx * cx + cy * cy
    const x = (a2 * cy - c2 * ay) / determinant + coord(origin, 0)
    const y = (ax * c2 - cx * a2) / determinant + coord(origin, 1)
    const radius = Math.hypot(x - coord(origin, 0), y - coord(origin, 1))
    if (!(radius > tolerance)) continue
    const radialTolerance = Math.max(radius * 0.005, tolerance * 4)
    if (ring.some(id => Math.abs(Math.hypot(coord(id, 0) - x, coord(id, 1) - y) - radius) > radialTolerance)) continue
    const angles = ring.map(id => Math.atan2(coord(id, 1) - y, coord(id, 0) - x))
    let sweep = 0, direction = 0, valid = true
    for (let i = 0; i < angles.length; i++) {
      let gap = angles[(i + 1) % angles.length] - angles[i]
      if (gap > Math.PI) gap -= Math.PI * 2
      if (gap < -Math.PI) gap += Math.PI * 2
      if (!direction) direction = Math.sign(gap)
      if (Math.abs(gap) > Math.PI / 2 + 1e-4 || Math.sign(gap) !== direction) { valid = false; break }
      sweep += gap
    }
    if (!valid || Math.abs(Math.abs(sweep) - Math.PI * 2) > 1e-4) continue
    const center = nodes[origin].point.clone()
    center.setComponent(axes[0], x); center.setComponent(axes[1], y)
    const axisU = new THREE.Vector3().setComponent(axes[0], 1)
    const axisV = new THREE.Vector3().setComponent(axes[1], 1)
    circles.push({ center, radius, axisU, axisV, ringCount: ring.length })
    boundary.forEach(edge => consumed.add(edge))
  }
  if (!circles.length) return null
  const output = []
  edges.forEach((edge, i) => { if (!consumed.has(i)) output.push(...edge.points) })
  const preservedSegmentCount = output.length / 2
  for (const circle of circles) for (let segment = 0; segment < 64; segment++) {
    for (const step of [segment, segment + 1]) {
      const angle = step / 64 * Math.PI * 2
      output.push(circle.center.clone().addScaledVector(circle.axisU, Math.cos(angle) * circle.radius)
        .addScaledVector(circle.axisV, Math.sin(angle) * circle.radius))
    }
  }
  object.geometry = new THREE.BufferGeometry().setFromPoints(output)
  object.isLineSegments = true
  object.isLineLoop = false
  object.type = 'LineSegments'
  object.userData.importedCurveType = 'CIRCLE_BOUNDARY'
  object.userData.importedCircleSource = 'closed-segment-contours'
  object.userData.importedCircleCount = circles.length
  return { circle: circles[0], circles, preservedSegmentCount }
}
