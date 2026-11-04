// Keep geometric corners; a smooth sampled run has only its ends and midpoint.
// Display tessellation stays intact for rendering/nearest/intersection queries.
export function sparseCurvePoints (input, closed = false) {
  const pts = input.map(p => p.slice()), dist = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]))
  if (pts.length > 1 && dist(pts[0],pts.at(-1)) < 1e-8) { pts.pop(); closed = true }
  const output=[], cells=new Map(), tolerance=1e-8
  // Looking through every emitted corner made complex blocks quadratic. Check
  // neighboring tolerance cells instead, retaining the same distance rule.
  const add=(point,type)=>{
    const cell=[0,1,2].map(axis=>Math.floor((point[axis]??0)/tolerance))
    for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
      const bucket=cells.get(`${type}:${cell[0]+x},${cell[1]+y},${cell[2]+z}`)
      if(bucket?.some(candidate=>dist(candidate,point)<tolerance))return
    }
    const key=`${type}:${cell.join(',')}`
    if(!cells.has(key))cells.set(key,[])
    cells.get(key).push(point)
    output.push({point,type})
  }
  if (pts.length < 2) return pts.map(point=>({point,type:'endpoint'}))
  // A closed circular polyline may have hundreds of sampled CAD vertices.
  if (closed && pts.length >= 8) {
    const a=pts[0],b=pts[Math.floor(pts.length/3)],c=pts[Math.floor(pts.length*2/3)]
    // Work in the two varying axes (CAD XY or top-view XZ).
    const ranges=[0,1,2].map(k=>{let min=Infinity,max=-Infinity;for(const p of pts){min=Math.min(min,p[k]);max=Math.max(max,p[k])}return max-min})
    const axes=[0,1,2].sort((i,j)=>ranges[j]-ranges[i]).slice(0,2),[x,y]=axes
    const bx=b[x]-a[x],by=b[y]-a[y],cx=c[x]-a[x],cy=c[y]-a[y],d=2*(bx*cy-by*cx)
    if(Math.abs(d)>1e-12){const center=a.slice();center[x]+=((bx*bx+by*by)*cy-(cx*cx+cy*cy)*by)/d;center[y]+=(bx*(cx*cx+cy*cy)-cx*(bx*bx+by*by))/d;const radius=dist(center,a)
      if(pts.every(p=>Math.abs(dist(center,p)-radius)<=Math.max(1e-8,radius*1e-5))){add(center,'center');for(const [axis,sign]of [[x,1],[y,1],[x,-1],[y,-1]]){const p=center.slice();p[axis]+=sign*radius;add(p,'quadrant')}return output}
    }
  }
  const anchors=closed?[]:[0]
  for(let i=closed?0:1;i<(closed?pts.length:pts.length-1);i++){
    const a=pts[(i+pts.length-1)%pts.length],b=pts[i],c=pts[(i+1)%pts.length],u=b.map((v,k)=>v-a[k]),v=c.map((n,k)=>n-b[k]),length=dist(a,b)*dist(b,c)
    if(!length||Math.acos(Math.max(-1,Math.min(1,u.reduce((s,n,k)=>s+n*v[k],0)/length)))>.2)anchors.push(i)
  }
  if(!closed)anchors.push(pts.length-1)
  if(!anchors.length)anchors.push(0)
  const midpoint=run=>{const lengths=run.slice(1).map((p,i)=>dist(run[i],p));let remaining=lengths.reduce((a,b)=>a+b,0)/2;for(let i=0;i<lengths.length;i++){if(remaining<=lengths[i])return run[i].map((v,k)=>v+(run[i+1][k]-v)*remaining/(lengths[i]||1));remaining-=lengths[i]}return run[0]}
  for(let i=0;i<anchors.length-(closed?0:1);i++){const start=anchors[i],end=anchors[(i+1)%anchors.length],run=[pts[start]];for(let j=(start+1)%pts.length;j!==end;j=(j+1)%pts.length)run.push(pts[j]);run.push(pts[end]);add(pts[start],'endpoint');add(pts[end],'endpoint');add(midpoint(run),'midpoint')}
  return output
}

export function sparseSegmentPoints (segments) {
  const nodes=new Map(),edges=[],key=p=>p.map(v=>Math.round(v*1e7)).join(',')
  for(const segment of segments){const a=key(segment.start),b=key(segment.end);if(a===b)continue;const index=edges.length;edges.push({a,b});for(const[k,p]of [[a,segment.start],[b,segment.end]]){if(!nodes.has(k))nodes.set(k,{point:p,edges:[]});nodes.get(k).edges.push(index)}}
  const used=new Set(),result=[],ids=new Set()
  const walk=(start,index)=>{const points=[nodes.get(start).point];let node=start;while(!used.has(index)){used.add(index);const edge=edges[index];node=edge.a===node?edge.b:edge.a;points.push(nodes.get(node).point);if(node===start||nodes.get(node).edges.length!==2)break;const next=nodes.get(node).edges.find(i=>!used.has(i));if(next===undefined)break;index=next}for(const p of sparseCurvePoints(points,node===start)){const id=p.type+':'+key(p.point);if(!ids.has(id)){ids.add(id);result.push(p)}}}
  for(const[k,node]of nodes)if(node.edges.length!==2)for(const i of node.edges)if(!used.has(i))walk(k,i)
  edges.forEach((e,i)=>{if(!used.has(i))walk(e.a,i)})
  return result
}
