export const cloneDrawingGeometry = geometry => JSON.parse(JSON.stringify(geometry))
const finite = value => Number.isFinite(value)
const validPoint = p => p && finite(p.x) && finite(p.y) && (p.z === undefined || finite(p.z))
const same = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)<1e-9
const requirePoint = p => { if(!validPoint(p))throw new RangeError('Enter a finite CAD point.');return {...p} }
const positive = n => {if(!finite(n)||n<=0)throw new RangeError('Enter a value greater than zero.');return n}

export function editLine (geometry, change) {
  const g=cloneDrawingGeometry(geometry)
  if(g.kind!=='line')throw new RangeError('Select a native LINE.')
  if(change.operation==='endpoint'){if(![0,1].includes(change.index))throw new RangeError('Choose endpoint 0 or 1.');g[change.index===0?'start':'end']=requirePoint(change.point)}
  else if(change.operation==='move')for(const p of [g.start,g.end]){p.x+=requirePoint(change.delta).x;p.y+=change.delta.y}
  else if(change.operation==='lengthAngle') {
    const length=positive(change.length ?? Math.hypot(g.end.x-g.start.x,g.end.y-g.start.y))
    const angle=change.angleDegrees ?? Math.atan2(g.end.y-g.start.y,g.end.x-g.start.x)*180/Math.PI
    if(!finite(angle))throw new RangeError('Enter a finite angle.')
    g.end={...g.end,x:g.start.x+length*Math.cos(angle*Math.PI/180),y:g.start.y+length*Math.sin(angle*Math.PI/180)}
  } else throw new RangeError('Unsupported LINE operation.')
  if(!validPoint(g.start)||!validPoint(g.end)||same(g.start,g.end))throw new RangeError('LINE endpoints must be different.')
  return g
}
export function editCircle (geometry, change) {
  const g=cloneDrawingGeometry(geometry)
  if(g.kind!=='circle')throw new RangeError('Select a native CIRCLE.')
  if(change.operation==='center')g.center=requirePoint(change.point)
  else if(change.operation==='radius')g.radius=positive(change.point?Math.hypot(requirePoint(change.point).x-g.center.x,change.point.y-g.center.y):change.value)
  else if(change.operation==='diameter')g.radius=positive(change.value)/2
  else throw new RangeError('Unsupported CIRCLE operation.')
  return g
}
export function editPolyline (geometry, change) {
  const g=cloneDrawingGeometry(geometry),i=change.index,n=g.vertices?.length
  if(g.kind!=='polyline')throw new RangeError('Select a native polyline.')
  if(change.operation==='setClosed')g.closed=Boolean(change.closed)
  else {
    if(!Number.isInteger(i)||i<0||i>=n)throw new RangeError('Choose an existing vertex or segment.')
    const previous=(i+n-1)%n, next=(i+1)%n
    const affected=change.operation==='insertVertex'?[i]:change.operation==='moveSegment'?[previous,i,next]:[previous,i]
    if(affected.some(k=>g.bulges?.[k] && (g.closed||k<n-1)))throw new RangeError('This operation touches an arc segment; its bulge must be preserved.')
    if(change.operation==='moveVertex')g.vertices[i]=requirePoint(change.point)
    else if(change.operation==='moveSegment') {
      if(!g.closed&&i===n-1)throw new RangeError('The last open vertex has no following segment.')
      requirePoint(change.delta);for(const k of [i,next]){g.vertices[k].x+=change.delta.x;g.vertices[k].y+=change.delta.y}
    } else if(change.operation==='insertVertex') {
      if(!g.closed&&i===n-1)throw new RangeError('Choose a segment, not the last open vertex.')
      const p=requirePoint(change.point),a=g.vertices[i],b=g.vertices[next],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)
      const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/(length*length)
      if(!(t>0&&t<1)||Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx)>1e-8*Math.max(1,length))throw new RangeError('Insert a point inside the chosen straight segment.')
      if(g.variableWidth)throw new RangeError('Variable-width segment insertion is not supported.')
      g.vertices.splice(i+1,0,p);g.bulges.splice(i+1,0,0)
      for(const key of ['startWidths','endWidths'])if(g[key])g[key].splice(i+1,0,g[key][i])
    } else if(change.operation==='removeVertex') {
      if(g.variableWidth)throw new RangeError('Variable-width vertex removal is not supported.')
      g.vertices.splice(i,1);g.bulges.splice(i,1)
      for(const key of ['startWidths','endWidths'])g[key]?.splice(i,1)
    } else throw new RangeError('Unsupported polyline operation.')
  }
  if(g.vertices.filter((p,i,a)=>a.findIndex(q=>same(p,q))===i).length<(g.closed?3:2)||g.vertices.some(p=>!validPoint(p)))throw new RangeError('A closed polyline needs three vertices; an open polyline needs two.')
  for(let k=0;k<g.vertices.length-(g.closed?0:1);k++)if(same(g.vertices[k],g.vertices[(k+1)%g.vertices.length]))throw new RangeError('Consecutive vertices must be different.')
  return g
}
export function editDrawingGeometry (geometry, change) {
  return geometry?.kind==='line'?editLine(geometry,change):geometry?.kind==='circle'?editCircle(geometry,change):editPolyline(geometry,change)
}
