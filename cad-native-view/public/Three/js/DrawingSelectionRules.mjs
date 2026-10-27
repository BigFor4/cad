// Lock only after meaningful horizontal motion; vertical jitter cannot choose a mode.
export function lockSelectionMode(start, point, lockedMode = null, threshold = 4) {
  if (lockedMode) return lockedMode
  const dx = point.x - start.x
  return Math.abs(dx) >= threshold ? dx < 0 ? 'crossing' : 'window' : null
}
export function isBlockTextFragment(userData) {
  return userData?.odaDrawingRole === 'text' && String(userData?.dwgEntityType || '').toUpperCase() === 'ACDBBLOCKREFERENCE'
}
export function updateSelection(current, hits, operation = 'add') {
  const hitSet = new Set(hits)
  return operation === 'remove' ? current.filter(id => !hitSet.has(id)) : [...new Set([...current, ...hits])]
}
const inside = (p, r) => p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY
function segmentIntersects(a, b, r) {
  let lo = 0, hi = 1
  for (const [p, q] of [[a.x-b.x,a.x-r.minX],[b.x-a.x,r.maxX-a.x],[a.y-b.y,a.y-r.minY],[b.y-a.y,r.maxY-a.y]]) {
    if (p === 0) { if (q < 0) return false; continue }
    const t=q/p
    if (p<0) lo=Math.max(lo,t); else hi=Math.min(hi,t)
    if (lo>hi) return false
  }
  return true
}
function inPolygon(p, polygon) {
  let result = false
  for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
    const a=polygon[i], b=polygon[j]
    if ((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) result=!result
  }
  return result
}
export function matchesSelectionShape({segments = [], polygons = [], points = []}, rect, mode) {
  const all = [...points, ...segments.flat(), ...polygons.flat()]
  if (!all.length) return false
  if (mode==='window') return all.every(p=>inside(p,rect))
  if (all.some(p=>inside(p,rect)) || segments.some(([a,b])=>segmentIntersects(a,b,rect))) return true
  const corner={x:rect.minX,y:rect.minY}
  return polygons.some(polygon => inPolygon(corner,polygon) || polygon.some((a,i)=>segmentIntersects(a,polygon[(i+1)%polygon.length],rect)))
}

const cross = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
const onEdge = (p,a,b) => Math.abs(cross(a,b,p))<1e-10 && p.x>=Math.min(a.x,b.x)-1e-10 && p.x<=Math.max(a.x,b.x)+1e-10 && p.y>=Math.min(a.y,b.y)-1e-10 && p.y<=Math.max(a.y,b.y)+1e-10
const polygonContains = (p,poly) => poly.some((a,i)=>onEdge(p,a,poly[(i+1)%poly.length])) || inPolygon(p,poly)
function edgesMeet(a,b,c,d) {
  return onEdge(a,c,d)||onEdge(b,c,d)||onEdge(c,a,b)||onEdge(d,a,b)||
    (cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0)
}
export function matchesSelectionPolygon({segments=[],polygons=[],points=[]}, polygon, mode) {
  if(polygon.length<3)return false
  const all=[...points,...segments.flat(),...polygons.flat()]
  if(!all.length)return false
  const edges=[...segments,...polygons.flatMap(p=>p.map((a,i)=>[a,p[(i+1)%p.length]]))]
  if(mode==='crossing')return all.some(p=>polygonContains(p,polygon)) || edges.some(([a,b])=>polygon.some((c,i)=>edgesMeet(a,b,c,polygon[(i+1)%polygon.length]))) || polygons.some(p=>polygonContains(polygon[0],p))
  if(!all.every(p=>polygonContains(p,polygon)))return false
  // Split at every boundary intersection: endpoints alone miss a segment
  // that exits and re-enters a concave selection polygon.
  return edges.every(([a,b])=>{
    const ts=[0,1],dx=b.x-a.x,dy=b.y-a.y
    for(let i=0;i<polygon.length;i++){
      const c=polygon[i],d=polygon[(i+1)%polygon.length],ex=d.x-c.x,ey=d.y-c.y,den=dx*ey-dy*ex
      if(Math.abs(den)<1e-12)continue
      const t=((c.x-a.x)*ey-(c.y-a.y)*ex)/den,u=((c.x-a.x)*dy-(c.y-a.y)*dx)/den
      if(t>0&&t<1&&u>=0&&u<=1)ts.push(t)
    }
    ts.sort((a,b)=>a-b)
    return ts.slice(1).every((t,i)=>{const m=(t+ts[i])/2;return polygonContains({x:a.x+dx*m,y:a.y+dy*m},polygon)})
  })
}
