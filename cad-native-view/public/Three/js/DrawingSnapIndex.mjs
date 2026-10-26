import { yieldDrawingTask } from './DrawingYield.mjs'
import { Box3, Frustum, Matrix4, Vector3 } from '../build/three.module.js'

// World-space BVH survives camera changes. A CSS aperture becomes a narrow
// frustum, so elevated/parented geometry is included without assuming CAD Y=0.
export function createDrawingSnapIndex (entries) {
  const items = entries.map((entry, order) => ({ entry, order, bounds: new Box3().setFromPoints(entry.point ? [entry.point] : [entry.start, entry.end]) }))
  function build (items) {
    if (!items.length) return null
    const bounds = new Box3().makeEmpty()
    for (const item of items) bounds.union(item.bounds)
    if (items.length <= 16) return { bounds, items }
    const size = bounds.getSize(new Vector3()), axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z'
    items.sort((a,b) => (a.bounds.min[axis]+a.bounds.max[axis]) - (b.bounds.min[axis]+b.bounds.max[axis]) || a.order-b.order)
    const split = items.length >> 1
    return { bounds, left:build(items.slice(0,split)), right:build(items.slice(split)) }
  }
  return drawingSnapTree(build(items), items)
}

function drawingSnapTree(root, items) {
  return {
    // Refit after a rigid object transform without resorting or rebuilding the
    // BVH. Snap entries retain their source-local coordinates in the viewport.
    refit () {
      for (const item of items) item.bounds.setFromPoints(item.entry.point ? [item.entry.point] : [item.entry.start, item.entry.end])
      function refitNode (node) {
        if (!node) return null
        node.bounds.makeEmpty()
        if (node.items) for (const item of node.items) node.bounds.union(item.bounds)
        else node.bounds.union(refitNode(node.left)).union(refitNode(node.right))
        return node.bounds
      }
      refitNode(root)
      return this
    },
    query (pointer, view, aperture = 13) {
      const { camera, viewportRectCss: rect } = view
      if (!(rect.width > 0 && rect.height > 0 && aperture > 0)) return []
      camera.updateMatrixWorld(true)
      const x = (pointer.x-rect.left)*2/rect.width-1, y = 1-(pointer.y-rect.top)*2/rect.height
      const sx = rect.width/(2*aperture), sy = rect.height/(2*aperture)
      const crop = new Matrix4().set(sx,0,0,-x*sx, 0,sy,0,-y*sy, 0,0,1,0, 0,0,0,1)
      const frustum = new Frustum().setFromProjectionMatrix(crop.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse))
      const result=[]
      function visit (node) {
        if (!node || !frustum.intersectsBox(node.bounds)) return
        if (node.items) { for (const item of node.items) if (frustum.intersectsBox(item.bounds)) result.push(item) }
        else { visit(node.left);visit(node.right) }
      }
      visit(root)
      return result.sort((a,b)=>a.order-b.order).map(item=>item.entry)
    }
  }
}

// Build without one long sort/traversal on the input thread. Morton ordering
// determines only tree locality; every query still tests exact world bounds.
export async function createDrawingSnapIndexProgressive(entries, {signal, yieldTask = yieldDrawingTask, budgetMs = 5, onSlice} = {}) {
  function* build() {
    const items=[],extent=new Box3().makeEmpty()
    for(let i=0;i<entries.length;i++) {
      const entry=entries[i],bounds=new Box3().setFromPoints(entry.point?[entry.point]:[entry.start,entry.end])
      items.push({entry,order:i,bounds});extent.union(bounds)
      if(i%128===127)yield
    }
    const size=extent.getSize(new Vector3()),spread=value=>{let n=value&1023;n=(n|(n<<16))&0x030000ff;n=(n|(n<<8))&0x0300f00f;n=(n|(n<<4))&0x030c30c3;return(n|(n<<2))&0x09249249}
    for(let i=0;i<items.length;i++) {
      const b=items[i].bounds,quantize=axis=>Math.max(0,Math.min(1023,Math.floor(((b.min[axis]+b.max[axis])/2-extent.min[axis])/(size[axis]||1)*1023)))
      items[i].key=(spread(quantize('x'))|(spread(quantize('y'))<<1)|(spread(quantize('z'))<<2))>>>0
      if(i%128===127)yield
    }
    let from=items.slice(),to=new Array(items.length),work=0
    for(let width=1;width<items.length;width*=2) {
      for(let start=0;start<items.length;start+=2*width) {
        const mid=Math.min(start+width,items.length),end=Math.min(start+2*width,items.length);let a=start,b=mid
        for(let k=start;k<end;k++) {
          to[k]=b>=end||a<mid&&(from[a].key<from[b].key||from[a].key===from[b].key&&from[a].order<from[b].order)?from[a++]:from[b++]
          if(++work%256===0)yield
        }
      }
      ;[from,to]=[to,from]
    }
    let nodes=[]
    for(let start=0;start<from.length;start+=16){const leaf={bounds:new Box3().makeEmpty(),items:from.slice(start,start+16)};for(const item of leaf.items)leaf.bounds.union(item.bounds);nodes.push(leaf);if(start%256===0)yield}
    while(nodes.length>1) {
      const parents=[]
      for(let i=0;i<nodes.length;i+=2){if(i+1===nodes.length)parents.push(nodes[i]);else parents.push({left:nodes[i],right:nodes[i+1],bounds:nodes[i].bounds.clone().union(nodes[i+1].bounds)});if(i%128===0)yield}
      nodes=parents
    }
    return drawingSnapTree(nodes[0]||null,items)
  }
  const iterator=build()
  for(;;) {
    if(signal?.aborted){const error=new Error('Snap preparation cancelled');error.name='AbortError';throw error}
    const started=performance.now();let result
    do {result=iterator.next()} while(!result.done&&performance.now()-started<budgetMs)
    onSlice?.(performance.now()-started)
    if(result.done)return result.value
    await yieldTask()
  }
}

// Perspective screen fractions differ from world fractions along a segment.
export function drawingSegmentWorldFraction (screenFraction, start, end, camera) {
  if (!camera.isPerspectiveCamera) return screenFraction
  const a = start.clone().applyMatrix4(camera.matrixWorldInverse), b = end.clone().applyMatrix4(camera.matrixWorldInverse)
  const denominator = (1-screenFraction)*b.z + screenFraction*a.z
  return denominator ? screenFraction*a.z/denominator : NaN
}

// Imported drawings sometimes contain a circle only as a dense, connected
// LineSegments approximation. Those vertices are tessellation samples, not CAD
// endpoints or midpoints. Recognize a closed, near-planar ring so the viewport
// can expose center/quadrant snaps instead of dozens of false E/M points.
export function inferTessellatedCircle (points, { minSegments = 16, relativeTolerance = 0.015 } = {}) {
  if (!Array.isArray(points) || points.length < minSegments * 2 || points.length % 2) return null
  const segmentCount = points.length / 2
  if (segmentCount < minSegments || points.some(point => !point || ![point.x, point.y, point.z].every(Number.isFinite))) return null

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y)
    minZ = Math.min(minZ, point.z); maxZ = Math.max(maxZ, point.z)
  }
  const extent = Math.max(maxX - minX, maxZ - minZ)
  if (!(extent > 0) || maxY - minY > extent * relativeTolerance) return null

  const starts = []
  for (let i = 0; i < points.length; i += 2) starts.push(points[i])
  const center = points[0].clone()
  center.set(0, starts.reduce((sum, point) => sum + point.y, 0) / segmentCount, 0)
  for (const point of starts) { center.x += point.x / segmentCount; center.z += point.z / segmentCount }

  const radii = starts.map(point => Math.hypot(point.x - center.x, point.z - center.z))
  const radius = radii.reduce((sum, value) => sum + value, 0) / segmentCount
  if (!(radius > 0) || radii.some(value => Math.abs(value - radius) > radius * relativeTolerance)) return null

  const connectionTolerance = Math.max(radius * relativeTolerance * 2, 1e-7)
  for (let i = 0; i < segmentCount; i++) {
    const end = points[i * 2 + 1]
    const nextStart = points[((i + 1) % segmentCount) * 2]
    if (end.distanceTo(nextStart) > connectionTolerance) return null
  }

  const angles = starts.map(point => Math.atan2(point.z - center.z, point.x - center.x)).sort((a, b) => a - b)
  let largestGap = angles[0] + Math.PI * 2 - angles[angles.length - 1]
  for (let i = 1; i < angles.length; i++) largestGap = Math.max(largestGap, angles[i] - angles[i - 1])
  if (largestGap > Math.PI * 2 / segmentCount * 2.5) return null
  return { center, radius }
}

// Fit only connected, planar circular arcs. Ordinary polyline corners keep
// their endpoints; the fit must agree with every rendering sample.
export function inferTessellatedArc(points) {
  if(points.length<16 || points.length%2)return null
  const vertices=points.filter((_,i)=>i%2===0).concat(points[points.length-1])
  const a=vertices[0],b=vertices[Math.floor(vertices.length/2)].clone().sub(a),c=vertices[vertices.length-1].clone().sub(a)
  const determinant=2*(b.x*c.z-b.z*c.x)
  if(Math.abs(determinant)<1e-12)return null
  const bx=b.x*b.x+b.z*b.z,cx=c.x*c.x+c.z*c.z
  const center=a.clone().add(a.clone().set((bx*c.z-cx*b.z)/determinant,0,(b.x*cx-c.x*bx)/determinant))
  const radius=Math.hypot(a.x-center.x,a.z-center.z)
  if(!(radius>0) || vertices.some(p=>Math.abs(p.y-a.y)>radius*.001 || Math.abs(Math.hypot(p.x-center.x,p.z-center.z)-radius)>radius*.002))return null
  let sweep=0,previous=Math.atan2(a.z-center.z,a.x-center.x),direction=0
  for(let i=1;i<vertices.length;i++){
    if(points[(i-1)*2+1].distanceTo(vertices[i])>radius*1e-5)return null
    const angle=Math.atan2(vertices[i].z-center.z,vertices[i].x-center.x)
    const step=Math.atan2(Math.sin(angle-previous),Math.cos(angle-previous))
    if(Math.abs(step)>.5 || Math.abs(step)<1e-9 || direction && Math.sign(step)!==direction)return null
    direction=Math.sign(step);sweep+=step;previous=angle
  }
  if(Math.abs(sweep)<.1 || Math.abs(sweep)>=Math.PI*2-.001)return null
  return{center,radius,start:Math.atan2(a.z-center.z,a.x-center.x),sweep}
}

// SVG blocks batch independent subpaths into one LineSegments object. Classify
// each connected contour before treating its rendering samples as CAD vertices.
export function separateTessellatedCircles(points) {
  const circles=[], arcs=[], segments=[]
  if (!points.length) return {circles,arcs,segments}
  let extent=0
  const origin=points[0]
  for(const point of points)extent=Math.max(extent,point.distanceTo(origin))
  const toleranceSquared=Math.max(extent*1e-7,1e-8)**2
  let run=[]
  const flush=()=>{if(!run.length)return;const circle=inferTessellatedCircle(run),arc=circle?null:inferTessellatedArc(run);if(circle)circles.push(circle);else if(arc)arcs.push(arc);else for(const point of run)segments.push(point);run=[]}
  for(let index=0;index+1<points.length;index+=2){
    const start=points[index],end=points[index+1]
    if(run.length && run[run.length-1].distanceToSquared(start)>toleranceSquared)flush()
    run.push(start,end)
    if(run.length>=6 && end.distanceToSquared(run[0])<=toleranceSquared)flush()
  }
  flush()
  return {circles,arcs,segments}
}
