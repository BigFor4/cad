import {getMeshBoundarySegments} from '../Three/js/DrawingSelectionGeometry.mjs';
// Original planar face tracing for a solid-fill paint tool. CAD boundaries are
// geometry, not pixels: zoom and background colors cannot change the region.
export function tracePaintFaces(segments,point,tolerance=1e-6) {
 // Sweep bounding boxes instead of testing every pair in the drawing. Most
 // CAD edges are disjoint; a global edge-count limit rejected simple rooms.
 const cuts=segments.map(()=>[0,1]),cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
 const cutAtEndpoint=(p,a,b,list)=>{const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy;if(!length2)return;const t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/length2;if(t>0&&t<1&&Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)<=tolerance)list.push(t);};
 const bounds=segments.map(([a,b],i)=>({i,minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minY:Math.min(a[1],b[1]),maxY:Math.max(a[1],b[1])})).sort((a,b)=>a.minX-b.minX);
 for(let left=0;left<bounds.length;left++)for(let right=left+1;right<bounds.length&&bounds[right].minX<=bounds[left].maxX+tolerance;right++){
  const first=bounds[left],second=bounds[right];if(first.maxY+tolerance<second.minY||second.maxY+tolerance<first.minY)continue;const i=first.i,j=second.i;
  const [a,b]=segments[i],[c,d]=segments[j],r=sub(b,a),s=sub(d,c),den=cross(r,s);
  // Tessellated curves can end just short of another edge. Split at nearby
  // endpoints as well as exact intersections, including collinear overlaps.
  cutAtEndpoint(a,c,d,cuts[j]);cutAtEndpoint(b,c,d,cuts[j]);cutAtEndpoint(c,a,b,cuts[i]);cutAtEndpoint(d,a,b,cuts[i]);
  if(Math.abs(den)<1e-12)continue;
  const v=sub(c,a),t=cross(v,s)/den,u=cross(v,r)/den;if(t>1e-9&&t<1-1e-9&&u>=0&&u<=1)cuts[i].push(t);if(u>1e-9&&u<1-1e-9&&t>=0&&t<=1)cuts[j].push(u);
 }
 const nodes=[],lookup=new Map(),edges=new Set();
 const node=p=>{const x=Math.floor(p[0]/tolerance),y=Math.floor(p[1]/tolerance);let closest=-1,distance=tolerance;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(const i of lookup.get((x+dx)+','+(y+dy))||[]){const d=Math.hypot(nodes[i].p[0]-p[0],nodes[i].p[1]-p[1]);if(d<=distance){closest=i;distance=d;}}
  if(closest>=0)return closest;const k=x+','+y,i=nodes.length;nodes.push({p,links:[]});const bucket=lookup.get(k)||[];bucket.push(i);lookup.set(k,bucket);return i;};
 segments.forEach(([a,b],i)=>{const ts=[...new Set(cuts[i])].sort((a,b)=>a-b);for(let k=1;k<ts.length;k++){const pair=[ts[k-1],ts[k]].map(t=>node([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]));const [u,v]=pair;if(u===v)continue;const key=Math.min(u,v)+':'+Math.max(u,v);if(edges.has(key))continue;edges.add(key);nodes[u].links.push(v);nodes[v].links.push(u);}});
 // A dangling wire or a bridge between two islands is not a region boundary.
 // Remove graph bridges before walking faces; otherwise the face ring walks
 // out and back along a spur and supplies a self-touching hole to triangulation.
 const discovered=new Int32Array(nodes.length),low=new Int32Array(nodes.length),parent=new Int32Array(nodes.length).fill(-1),bridges=new Set();let time=0;
 for(let start=0;start<nodes.length;start++){
  if(discovered[start])continue;discovered[start]=low[start]=++time;const stack=[{u:start,next:0}];
  while(stack.length){const frame=stack[stack.length-1],u=frame.u;
   if(frame.next<nodes[u].links.length){const v=nodes[u].links[frame.next++];if(v===parent[u])continue;if(!discovered[v]){parent[v]=u;discovered[v]=low[v]=++time;stack.push({u:v,next:0});}else low[u]=Math.min(low[u],discovered[v]);}
   else{stack.pop();const p=parent[u];if(p>=0){low[p]=Math.min(low[p],low[u]);if(low[u]>discovered[p])bridges.add(Math.min(u,p)+':'+Math.max(u,p));}}
  }
 }
 for(let u=0;u<nodes.length;u++)nodes[u].links=nodes[u].links.filter(v=>!bridges.has(Math.min(u,v)+':'+Math.max(u,v)));
 // Only disconnected contours can be islands. A neighbouring cell can start
 // on the outline (where point-in-polygon is ambiguous), but is never a hole.
 const components=new Int32Array(nodes.length).fill(-1);let component=0;
 for(let start=0;start<nodes.length;start++)if(components[start]<0){const stack=[start];components[start]=component;while(stack.length){const u=stack.pop();for(const v of nodes[u].links)if(components[v]<0){components[v]=component;stack.push(v);}}component++;}
 for(const n of nodes)n.links.sort((a,b)=>Math.atan2(nodes[a].p[1]-n.p[1],nodes[a].p[0]-n.p[0])-Math.atan2(nodes[b].p[1]-n.p[1],nodes[b].p[0]-n.p[0]));
 const visited=new Set(),faces=[];
 for(let start=0;start<nodes.length;start++)for(const next of nodes[start].links){if(visited.has(start+':'+next))continue;let u=start,v=next,ring=[],closed=false;for(let step=0;step<edges.size*2+1;step++){const key=u+':'+v;if(visited.has(key)){closed=u===start&&v===next;break;}visited.add(key);ring.push(nodes[u].p);const links=nodes[v].links,w=links[(links.indexOf(u)+links.length-1)%links.length];u=v;v=w;}
  const area=ring.reduce((sum,a,i)=>{const b=ring[(i+1)%ring.length];return sum+cross(a,b)},0)/2;if(closed&&area>tolerance*tolerance)faces.push({ring,area,component:components[start]});
 }
 const inside=(p,ring)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const outer=faces.filter(f=>inside(point,f.ring)).sort((a,b)=>a.area-b.area)[0];if(!outer)return null;
 const holes=faces.filter(f=>f.component!==outer.component&&f.area<outer.area&&inside(f.ring[0],outer.ring)&&!inside(point,f.ring));
 // Adjacent enclosed cells (e.g. the wedges inside a circle) form one
 // island. Earcut holes must not share edges with one another.
 const islandEdges=new Map(),key=p=>`${Math.round(p[0]/tolerance)},${Math.round(p[1]/tolerance)}`;
 for(const face of holes)for(let i=0;i<face.ring.length;i++){
  const a=face.ring[i],b=face.ring[(i+1)%face.ring.length],ak=key(a),bk=key(b),id=ak<bk?ak+'|'+bk:bk+'|'+ak;
  if(islandEdges.has(id))islandEdges.delete(id);else islandEdges.set(id,{a,b,ak,bk});
 }
 const outgoing=new Map();for(const edge of islandEdges.values()){const list=outgoing.get(edge.ak)||[];list.push(edge);outgoing.set(edge.ak,list);}
 const rings=[],used=new Set();for(const first of islandEdges.values()){
  if(used.has(first))continue;const ring=[];let edge=first;
  while(edge&&!used.has(edge)){used.add(edge);ring.push(edge.a);if(edge.bk===first.ak){if(ring.length>=3)rings.push(ring);break;}const angle=Math.atan2(edge.b[1]-edge.a[1],edge.b[0]-edge.a[0]);edge=outgoing.get(edge.bk)?.filter(next=>!used.has(next)).sort((a,b)=>((Math.atan2(a.b[1]-a.a[1],a.b[0]-a.a[0])-angle+Math.PI*2)%(Math.PI*2))-((Math.atan2(b.b[1]-b.a[1],b.b[0]-b.a[0])-angle+Math.PI*2)%(Math.PI*2)))[0];}
 }
 const areaOf=ring=>Math.abs(ring.reduce((sum,p,i)=>sum+cross(p,ring[(i+1)%ring.length]),0)/2);
 const topLevel=rings.filter(ring=>!rings.some(other=>other!==ring&&areaOf(other)>areaOf(ring)+tolerance*tolerance&&inside(ring[0],other)));
 return {outer:outer.ring,holes:topLevel};
}

export function triangulatePaintRegion(region,THREE){
 const outline=region.outer.map(p=>new THREE.Vector2(...p)),holes=region.holes.map(r=>r.map(p=>new THREE.Vector2(...p)));
 // ShapeUtils removes duplicate closing vertices in-place. Flatten only
 // afterwards, otherwise every following hole uses shifted vertex indices.
 const triangles=THREE.ShapeUtils.triangulateShape(outline,holes),points=[...outline,...holes.flat()],positions=[];
 for(const triangle of triangles)for(const i of triangle)positions.push(points[i].x,0,points[i].y);
 return positions;
}

export function findPaintRegion(segments,point,unit,maximum){
 const tolerance=Math.max(1e-7,unit*.1),within=(segment,radius)=>Math.min(segment[0][0],segment[1][0])<=point[0]+radius&&Math.max(segment[0][0],segment[1][0])>=point[0]-radius&&Math.min(segment[0][1],segment[1][1])<=point[1]+radius&&Math.max(segment[0][1],segment[1][1])>=point[1]-radius;
 for(const radius of [...new Set([32,96,256].map(p=>Math.min(maximum,p*unit)).concat(maximum))]){
  const region=tracePaintFaces(segments.filter(segment=>within(segment,radius)),point,tolerance);
  if(region){const reach=Math.max(...region.outer.flatMap(p=>[Math.abs(p[0]-point[0]),Math.abs(p[1]-point[1])]))+tolerance;return tracePaintFaces(segments.filter(segment=>within(segment,Math.max(radius,reach))),point,tolerance);}
 }return null;
}

export function createPaintTool(editor,THREE,commands,viewport,onMessage) {
 let active=false,color='#ffffff',opacity=1,preview=null,previewTimer=null,previewRegion=null,busy=false,worker=null,jobId=0,previewVersion=0;const pending=new Map(),regions=[];const meshBoundaries=new WeakMap();const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),cursor=document.createElement('div');
 cursor.className='cad-paint-cursor';cursor.style.cssText='display:none;position:absolute;z-index:1200;pointer-events:none;align-items:center;gap:8px;white-space:nowrap;transform:translate(-12px,-50%)';
 cursor.innerHTML='<i style="display:block;width:24px;height:24px;background:#fff;filter:drop-shadow(0 1px 1px #000);mask:url(/cad-native/paint-icon.svg) center/contain no-repeat"></i><span style="background:#1b232d;color:#fff;padding:4px 7px;border:1px solid #435163;border-radius:4px;font:11px sans-serif">Fill region</span>';
 viewport.append(cursor);
 function visible(o){for(let p=o;p&&p!==editor.scene;p=p.parent)if(!p.visible)return false;return true;}
 function context(e){const rect=viewport.getBoundingClientRect(),camera=editor.camera;ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);const point=ray.ray.intersectPlane(plane,new THREE.Vector3());if(!point)return null;const unit=camera.isOrthographicCamera?(camera.top-camera.bottom)/rect.height/camera.zoom:2*point.distanceTo(camera.position)*Math.tan(camera.fov*Math.PI/360)/rect.height/camera.zoom;ray.params.Line.threshold=unit*2;return {point,unit,rect};}
 let cached=null;const boxes=new WeakMap(),invalidate=()=>{cached=null;regions.length=0};
 for(const name of ['sceneGraphChanged','objectChanged','objectAdded','objectRemoved'])editor.signals[name]?.add(invalidate);
 function candidates(){if(!cached){cached=[];editor.scene.updateMatrixWorld(true);editor.scene.traverse(o=>{if(o.geometry&&!o.userData.cadDecoration&&o.userData.cadRole!=='helper'&&!o.userData.textBoxFrame){o.geometry.computeBoundingBox();boxes.set(o,o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));cached.push(o)}});}return cached.filter(visible);}
 function target(objects){const point=ray.ray.intersectPlane(plane,new THREE.Vector3());const nearby=point?objects.filter(o=>boxes.get(o)?.distanceToPoint(point)<=ray.params.Line.threshold*2):objects;const hits=ray.intersectObjects(nearby,false).filter(h=>!h.object.userData.locked&&!h.object.userData.layerLocked);const edge=hits.find(h=>h.object.isLine||(['LINE','LWPOLYLINE','POLYLINE_2D'].includes(h.object.userData.cadAnalytic?.geometry?.kind)&&h.object.userData.cadAnalytic.geometry.constantWidth));return (edge||hits[0])?.object;}
 function boundaries(objects,ctx){const segments=[],radius=ctx.radius??ctx.unit*Math.max(ctx.rect.width,ctx.rect.height)*1.5;
  const seen=new Set(),transpose=m=>Array.from({length:16},(_,i)=>m[(i%4)*4+Math.floor(i/4)]);
  for(const o of objects){
   const source=o.userData.cadAnalytic,g=source?.geometry;
   if(!o.isMesh||!g?.closed||!['LWPOLYLINE','POLYLINE_2D'].includes(g.kind)||seen.has(source.id))continue;seen.add(source.id);
   const frame=new THREE.Matrix4().fromArray(transpose(editor.scene.userData.cadCoordinates?.viewToWcs||[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])).invert().multiply(new THREE.Matrix4().fromArray(transpose(source.matrix)));
   const normal=new THREE.Vector3().fromArray(g.normal||[0,0,1]).normalize(),axis=(Math.abs(normal.x)<1/64&&Math.abs(normal.y)<1/64?new THREE.Vector3(0,1,0):new THREE.Vector3(0,0,1)).cross(normal).normalize();frame.multiply(new THREE.Matrix4().makeBasis(axis,new THREE.Vector3().crossVectors(normal,axis),normal));
   if(o.userData.cadInitialWorld?.clone)frame.premultiply(o.matrixWorld.clone().multiply(o.userData.cadInitialWorld.clone().invert()));
   const vertices=g.vertices||[],path=[];
   for(let i=0;i<vertices.length;i++){const a=vertices[i],b=vertices[(i+1)%vertices.length],bulge=g.bulges?.[i]||0,dx=b[0]-a[0],dy=b[1]-a[1];let points=[a,b];if(bulge&&Math.hypot(dx,dy)>1e-9){const factor=(1-bulge*bulge)/(4*bulge),cx=(a[0]+b[0])/2-dy*factor,cy=(a[1]+b[1])/2+dx*factor,r=Math.hypot(a[0]-cx,a[1]-cy),start=Math.atan2(a[1]-cy,a[0]-cx),sweep=4*Math.atan(bulge),n=Math.max(4,Math.ceil(Math.abs(sweep)/(Math.PI/128)));points=Array.from({length:n+1},(_,k)=>[cx+r*Math.cos(start+sweep*k/n),cy+r*Math.sin(start+sweep*k/n),a[2]||0]);}for(let k=1;k<points.length;k++){const pair=[points[k-1],points[k]].map(v=>new THREE.Vector3().fromArray(v).applyMatrix4(frame));if(pair.some(p=>Math.abs(p.x-ctx.point.x)<radius&&Math.abs(p.z-ctx.point.z)<radius))segments.push(pair.map(p=>[p.x,p.z]));}}
  }
  for(const o of objects){
   if(!o.isMesh||o.userData.cadText||o.userData.drawType==='text'||o.userData.odaDrawingRole==='text'||o.userData.markupTextOutline||o.userData.cadRole==='helper')continue;
   const box=boxes.get(o);if(box&&box.distanceToPoint(ctx.point)>radius)continue;
   // Triangle interiors are not barriers. Only the outside and hole contours
   // participate in connected-region coverage.
   if(seen.has(o.userData.cadAnalytic?.id))continue;
   let boundary=meshBoundaries.get(o.geometry);if(boundary===undefined){boundary=getMeshBoundarySegments(o.geometry);meshBoundaries.set(o.geometry,boundary);}if(!boundary)continue;
   for(let i=0;i+5<boundary.length;i+=6){const a=new THREE.Vector3(boundary[i],boundary[i+1],boundary[i+2]).applyMatrix4(o.matrixWorld),b=new THREE.Vector3(boundary[i+3],boundary[i+4],boundary[i+5]).applyMatrix4(o.matrixWorld);segments.push([[a.x,a.z],[b.x,b.z]]);}
  }
  for(const o of objects){if(boxes.get(o)?.distanceToPoint(ctx.point)>radius)continue;if(!o.isLine||o.userData.cadText||o.userData.drawType==='text'||o.userData.odaDrawingRole==='text')continue;const a=o.geometry.getAttribute('position');if(!a)continue;o.updateWorldMatrix(true,false);const index=o.geometry.index,count=index?index.count:a.count;const at=i=>new THREE.Vector3().fromBufferAttribute(a,index?index.getX(i%count):i%count).applyMatrix4(o.matrixWorld);for(let i=0;i<(o.isLineLoop?count:count-1);i+=o.isLineSegments?2:1){const p=at(i),q=at(i+1);if(Math.min(p.x,q.x)>ctx.point.x+radius||Math.max(p.x,q.x)<ctx.point.x-radius||Math.min(p.z,q.z)>ctx.point.z+radius||Math.max(p.z,q.z)<ctx.point.z-radius)continue;segments.push([[p.x,p.z],[q.x,q.z]]);}}
  return segments;
 }
 async function down(e){if(!active||e.button!==0||e.target.tagName!=='CANVAS')return;e.preventDefault();e.stopImmediatePropagation();if(busy)return;busy=true;clearPreview();try{
  const ctx=context(e);if(!ctx)return;const objects=candidates(),hit=target(objects);
  if(hit){const id=hit.userData.drawingEntityId||hit.userData.cadEntityId;const cohort=[];if(id)editor.scene.traverse(o=>{if(o.geometry&&visible(o)&&o.userData.cadRole!=='helper'&&(o.userData.drawingEntityId||o.userData.cadEntityId)===id)cohort.push(o)});else cohort.push(hit);const editable=editor.prepareCadEditObjects?.(cohort)||cohort;editor.execute(new commands.SetOdaObjectColorCommand(editor,editable,color+Math.round(opacity*255).toString(16).padStart(2,'0')));editor.deselect?.();editor.signals.selectionSetChanged?.dispatch([]);clearPreview();onMessage('Object color changed');return;}
  onMessage('Finding closed region…');const region=await findRegion(objects,ctx);if(!active)return;clearPreview();if(!region){onMessage('No closed boundary found at this point.');return;}
  const positions=triangulatePaintRegion(region,THREE);
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3));const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,opacity,transparent:opacity<1,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2}));mesh.renderOrder=-20;mesh.name='Solid fill';mesh.userData={drawType:'fill',entityType:'HATCH',drawingEntityId:'fill:'+mesh.uuid,cadLayerId:'viewport-default',layerName:'Markup',lineColor:color,opacity,fillRegion:region};editor.execute(new commands.AddObjectCommand(editor,mesh,false));onMessage('Solid fill created');
 }catch(error){onMessage(error.message);}finally{busy=false;}}
 function clearPreview(){previewVersion++;if(previewTimer)clearTimeout(previewTimer);previewTimer=null;if(preview){preview.removeFromParent();preview.geometry.dispose();preview.material.dispose();preview=null;}previewRegion=null;editor.requestDrawingRender?.();}
 async function findRegion(objects,ctx){
  const point=[ctx.point.x,ctx.point.z],inside=ring=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
  const cachedRegion=regions.find(region=>inside(region.outer)&&!region.holes.some(inside));if(cachedRegion)return cachedRegion;
  // Yield once so the busy state/cursor can paint before collecting geometry.
  await new Promise(resolve=>setTimeout(resolve,0));
  const segments=boundaries(objects,ctx),maximum=ctx.unit*Math.max(ctx.rect.width,ctx.rect.height)*1.5;let region;
  if(typeof Worker==='undefined')region=findPaintRegion(segments,point,ctx.unit,maximum);
  else{
   if(!worker){worker=new Worker(new URL('./paint-region-worker.mjs',import.meta.url),{type:'module'});worker.onmessage=({data})=>{const task=pending.get(data.id);if(!task)return;pending.delete(data.id);data.error?task.reject(Error(data.error)):task.resolve(data.region);};worker.onerror=()=>{for(const task of pending.values())task.reject(Error('Region worker failed.'));pending.clear();worker?.terminate();worker=null;};}
   region=await new Promise((resolve,reject)=>{const id=++jobId;pending.set(id,{resolve,reject});worker.postMessage({id,segments,point,unit:ctx.unit,maximum});});
  }
  if(region){regions.unshift(region);if(regions.length>16)regions.pop();}return region;
 }
 function showPreview(region){
  if(!region)return;const positions=triangulatePaintRegion(region,THREE);
  preview=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3)),new THREE.MeshBasicMaterial({color,opacity:.28,transparent:true,side:THREE.DoubleSide,depthWrite:false}));preview.renderOrder=-19;preview.userData={cadRole:'helper',cadPaintPreview:true};preview.raycast=()=>{};editor.scene.add(preview);previewRegion=region;editor.requestDrawingRender?.();
 }
 function move(e){if(!active||e.target.tagName!=='CANVAS')return;e.stopImmediatePropagation();e.target.style.cursor='none';const rect=viewport.getBoundingClientRect();cursor.style.display='flex';cursor.style.left=(e.clientX-rect.left)+'px';cursor.style.top=(e.clientY-rect.top)+'px';cursor.style.color=color;const ctx=context(e),hit=ctx&&target(candidates());cursor.querySelector('span').textContent=hit?'Change object color':'Fill connected region';clearPreview();const version=previewVersion;if(ctx&&!hit&&!busy)previewTimer=setTimeout(async()=>{try{const region=await findRegion(candidates(),ctx);if(active&&!busy&&version===previewVersion)showPreview(region);}catch{if(version===previewVersion)cursor.querySelector('span').textContent='No closed region preview';}},180);}
 function block(e){if(active&&e.target.tagName==='CANVAS'&&e.button===0){e.preventDefault();e.stopImmediatePropagation();}}
 const leave=()=>{cursor.style.display='none';clearPreview();};
 viewport.addEventListener('pointerdown',down,true);viewport.addEventListener('pointermove',move,true);viewport.addEventListener('pointerup',block,true);viewport.addEventListener('click',block,true);viewport.addEventListener('pointerleave',leave);
 return {setActive(value){active=value;if(value){editor.deselect?.();editor.signals.selectionSetChanged?.dispatch([]);}viewport.classList.toggle('cad-paint-active',value);editor.cadPaintActive=value;cursor.style.display='none';clearPreview();if(!value)viewport.querySelector('canvas')?.style.removeProperty('cursor');},get active(){return active},setColor(value){opacity=/^#[\da-f]{8}$/i.test(value)?parseInt(value.slice(7),16)/255:1;color=value.slice(0,7);clearPreview();},dispose(){active=false;worker?.terminate();for(const task of pending.values())task.reject(Error('Paint tool disposed'));pending.clear();editor.cadPaintActive=false;viewport.classList.remove('cad-paint-active');clearPreview();for(const name of ['sceneGraphChanged','objectChanged','objectAdded','objectRemoved'])editor.signals[name]?.remove(invalidate);viewport.removeEventListener('pointerdown',down,true);viewport.removeEventListener('pointermove',move,true);viewport.removeEventListener('pointerup',block,true);viewport.removeEventListener('click',block,true);viewport.removeEventListener('pointerleave',leave);cursor.remove()}};
}
