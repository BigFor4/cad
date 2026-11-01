import {getMeshBoundarySegments} from '../Three/js/DrawingSelectionGeometry.mjs';
// Original planar face tracing for a solid-fill paint tool. CAD boundaries are
// geometry, not pixels: zoom and background colors cannot change the region.
export function tracePaintFaces(segments,point,tolerance=1e-6) {
 if(segments.length>4000)throw Error('Too many boundaries here. Zoom closer before filling.');
 const cuts=segments.map(()=>[0,1]),cross=(a,b)=>a[0]*b[1]-a[1]*b[0],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
 for(let i=0;i<segments.length;i++)for(let j=i+1;j<segments.length;j++){
  const [a,b]=segments[i],[c,d]=segments[j],r=sub(b,a),s=sub(d,c),den=cross(r,s);if(Math.abs(den)<1e-12)continue;
  const v=sub(c,a),t=cross(v,s)/den,u=cross(v,r)/den;if(t>1e-9&&t<1-1e-9&&u>=0&&u<=1)cuts[i].push(t);if(u>1e-9&&u<1-1e-9&&t>=0&&t<=1)cuts[j].push(u);
 }
 const nodes=[],lookup=new Map(),edges=new Set();
 const node=p=>{const x=Math.round(p[0]/tolerance),y=Math.round(p[1]/tolerance),k=x+','+y;let i=lookup.get(k);if(i===undefined){i=nodes.length;lookup.set(k,i);nodes.push({p,links:[]});}return i;};
 segments.forEach(([a,b],i)=>{const ts=[...new Set(cuts[i])].sort((a,b)=>a-b);for(let k=1;k<ts.length;k++){const pair=[ts[k-1],ts[k]].map(t=>node([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]));const [u,v]=pair;if(u===v)continue;const key=Math.min(u,v)+':'+Math.max(u,v);if(edges.has(key))continue;edges.add(key);nodes[u].links.push(v);nodes[v].links.push(u);}});
 for(const n of nodes)n.links.sort((a,b)=>Math.atan2(nodes[a].p[1]-n.p[1],nodes[a].p[0]-n.p[0])-Math.atan2(nodes[b].p[1]-n.p[1],nodes[b].p[0]-n.p[0]));
 const visited=new Set(),faces=[];
 for(let start=0;start<nodes.length;start++)for(const next of nodes[start].links){if(visited.has(start+':'+next))continue;let u=start,v=next,ring=[],closed=false;for(let step=0;step<edges.size*2+1;step++){const key=u+':'+v;if(visited.has(key)){closed=u===start&&v===next;break;}visited.add(key);ring.push(nodes[u].p);const links=nodes[v].links,w=links[(links.indexOf(u)+links.length-1)%links.length];u=v;v=w;}
  const area=ring.reduce((sum,a,i)=>{const b=ring[(i+1)%ring.length];return sum+cross(a,b)},0)/2;if(closed&&area>tolerance*tolerance)faces.push({ring,area});
 }
 const inside=(p,ring)=>{let hit=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])hit=!hit;}return hit;};
 const outer=faces.filter(f=>inside(point,f.ring)).sort((a,b)=>a.area-b.area)[0];if(!outer)return null;
 const holes=faces.filter(f=>f!==outer&&f.area<outer.area&&inside(f.ring[0],outer.ring)&&!inside(point,f.ring));
 const immediate=holes.filter(f=>!holes.some(other=>other!==f&&other.area>f.area&&inside(f.ring[0],other.ring)));
 return {outer:outer.ring,holes:immediate.map(f=>f.ring)};
}

export function createPaintTool(editor,THREE,commands,viewport,onMessage) {
 let active=false,color='#ffffff',opacity=1,preview=null,previewTimer=null,previewRegion=null;const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0),cursor=document.createElement('div');
 cursor.className='cad-paint-cursor';cursor.style.cssText='display:none;position:absolute;z-index:1200;pointer-events:none;align-items:center;gap:8px;white-space:nowrap';
 cursor.innerHTML='<i style="display:block;width:24px;height:24px;background:currentColor;mask:url(/cad-native/paint-icon.svg) center/contain no-repeat"></i><span style="background:#1b232d;padding:4px 7px;border:1px solid #435163;border-radius:4px;font:11px sans-serif">Fill region</span>';
 viewport.append(cursor);
 function visible(o){for(let p=o;p&&p!==editor.scene;p=p.parent)if(!p.visible)return false;return true;}
 function context(e){const rect=viewport.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),editor.camera);const point=ray.ray.intersectPlane(plane,new THREE.Vector3());if(!point)return null;const unit=2*point.distanceTo(editor.camera.position)*Math.tan(editor.camera.fov*Math.PI/360)/rect.height/editor.camera.zoom;ray.params.Line.threshold=unit*2;return {point,unit,rect};}
 let cached=null;const boxes=new WeakMap(),invalidate=()=>{cached=null};
 for(const name of ['sceneGraphChanged','objectChanged','objectAdded','objectRemoved'])editor.signals[name]?.add(invalidate);
 function candidates(){if(!cached){cached=[];editor.scene.updateMatrixWorld(true);editor.scene.traverse(o=>{if(o.geometry&&!o.userData.cadDecoration&&o.userData.cadRole!=='helper'&&!o.userData.textBoxFrame){o.geometry.computeBoundingBox();boxes.set(o,o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));cached.push(o)}});}return cached.filter(visible);}
 function target(objects){const point=ray.ray.intersectPlane(plane,new THREE.Vector3());const nearby=point?objects.filter(o=>boxes.get(o)?.distanceToPoint(point)<=ray.params.Line.threshold*2):objects;const hits=ray.intersectObjects(nearby,false).filter(h=>!h.object.userData.locked&&!h.object.userData.layerLocked);const edge=hits.find(h=>h.object.isLine||(['LINE','LWPOLYLINE','POLYLINE_2D'].includes(h.object.userData.cadAnalytic?.geometry?.kind)&&h.object.userData.cadAnalytic.geometry.constantWidth));return (edge||hits[0])?.object;}
 function boundaries(objects,ctx){const segments=[],radius=ctx.unit*Math.max(ctx.rect.width,ctx.rect.height)*1.5;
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
   const boundary=getMeshBoundarySegments(o.geometry);if(!boundary)continue;
   for(let i=0;i+5<boundary.length;i+=6){const a=new THREE.Vector3(boundary[i],boundary[i+1],boundary[i+2]).applyMatrix4(o.matrixWorld),b=new THREE.Vector3(boundary[i+3],boundary[i+4],boundary[i+5]).applyMatrix4(o.matrixWorld);segments.push([[a.x,a.z],[b.x,b.z]]);}
  }
  for(const o of objects){if(boxes.get(o)?.distanceToPoint(ctx.point)>radius)continue;if(!o.isLine||o.userData.cadText||o.userData.drawType==='text'||o.userData.odaDrawingRole==='text')continue;const a=o.geometry.getAttribute('position');if(!a)continue;o.updateWorldMatrix(true,false);const index=o.geometry.index,count=index?index.count:a.count;const at=i=>new THREE.Vector3().fromBufferAttribute(a,index?index.getX(i):i).applyMatrix4(o.matrixWorld);for(let i=0;i+1<count;i+=o.isLineSegments?2:1){const p=at(i),q=at(i+1);if(Math.min(p.x,q.x)>ctx.point.x+radius||Math.max(p.x,q.x)<ctx.point.x-radius||Math.min(p.z,q.z)>ctx.point.z+radius||Math.max(p.z,q.z)<ctx.point.z-radius)continue;segments.push([[p.x,p.z],[q.x,q.z]]);}}
  return segments;
 }
 function down(e){if(!active||e.button!==0||e.target.tagName!=='CANVAS')return;e.preventDefault();e.stopImmediatePropagation();try{
  const ctx=context(e);if(!ctx)return;const objects=candidates(),hit=target(objects);
  if(hit){const id=hit.userData.drawingEntityId||hit.userData.cadEntityId;const cohort=[];if(id)editor.scene.traverse(o=>{if(o.geometry&&visible(o)&&o.userData.cadRole!=='helper'&&(o.userData.drawingEntityId||o.userData.cadEntityId)===id)cohort.push(o)});else cohort.push(hit);const editable=editor.prepareCadEditObjects?.(cohort)||cohort;editor.execute(new commands.SetOdaObjectColorCommand(editor,editable,color+Math.round(opacity*255).toString(16).padStart(2,'0')));clearPreview();onMessage('Object color changed');return;}
  const region=findRegion(objects,ctx);clearPreview();if(!region){onMessage('No closed boundary found at this point.');return;}
  const outline=region.outer.map(p=>new THREE.Vector2(...p)),holes=region.holes.map(r=>r.map(p=>new THREE.Vector2(...p))),points=[...outline,...holes.flat()],triangles=THREE.ShapeUtils.triangulateShape(outline,holes),positions=[];
  for(const tri of triangles)for(const i of tri)positions.push(points[i].x,0,points[i].y);
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3));const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,opacity,transparent:opacity<1,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2}));mesh.renderOrder=-20;mesh.name='Solid fill';mesh.userData={drawType:'fill',entityType:'HATCH',drawingEntityId:'fill:'+mesh.uuid,cadLayerId:'viewport-default',layerName:'Markup',lineColor:color,opacity,fillRegion:region};editor.execute(new commands.AddObjectCommand(editor,mesh));onMessage('Solid fill created');
 }catch(error){onMessage(error.message);}}
 function clearPreview(){if(previewTimer)clearTimeout(previewTimer);previewTimer=null;if(preview){preview.removeFromParent();preview.geometry.dispose();preview.material.dispose();preview=null;}previewRegion=null;editor.requestDrawingRender?.();}
 function findRegion(objects,ctx){return tracePaintFaces(boundaries(objects,ctx),[ctx.point.x,ctx.point.z],Math.max(1e-7,ctx.unit*.1));}
 function showPreview(region){
  if(!region)return;const outline=region.outer.map(p=>new THREE.Vector2(...p)),holes=region.holes.map(r=>r.map(p=>new THREE.Vector2(...p))),points=[...outline,...holes.flat()],triangles=THREE.ShapeUtils.triangulateShape(outline,holes),positions=[];
  for(const tri of triangles)for(const i of tri)positions.push(points[i].x,0,points[i].y);
  preview=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3)),new THREE.MeshBasicMaterial({color,opacity:.28,transparent:true,side:THREE.DoubleSide,depthWrite:false}));preview.renderOrder=-19;preview.userData={cadRole:'helper',cadPaintPreview:true};preview.raycast=()=>{};editor.scene.add(preview);previewRegion=region;editor.requestDrawingRender?.();
 }
 function move(e){if(!active||e.target.tagName!=='CANVAS')return;e.stopImmediatePropagation();e.target.style.cursor='none';const rect=viewport.getBoundingClientRect();cursor.style.display='flex';cursor.style.left=(e.clientX-rect.left+9)+'px';cursor.style.top=(e.clientY-rect.top+7)+'px';cursor.style.color=color;const ctx=context(e),hit=ctx&&target(candidates());cursor.querySelector('span').textContent=hit?'Change object color':'Fill connected region';clearPreview();if(ctx&&!hit)previewTimer=setTimeout(()=>{try{if(active)showPreview(findRegion(candidates(),ctx));}catch{cursor.querySelector('span').textContent='Zoom closer to inspect region';}},140);}
 function block(e){if(active&&e.target.tagName==='CANVAS'&&e.button===0){e.preventDefault();e.stopImmediatePropagation();}}
 const leave=()=>{cursor.style.display='none';clearPreview();};
 viewport.addEventListener('pointerdown',down,true);viewport.addEventListener('pointermove',move,true);viewport.addEventListener('pointerup',block,true);viewport.addEventListener('click',block,true);viewport.addEventListener('pointerleave',leave);
 return {setActive(value){active=value;cursor.style.display='none';clearPreview();if(!value)viewport.querySelector('canvas')?.style.removeProperty('cursor');},get active(){return active},setColor(value){opacity=/^#[\da-f]{8}$/i.test(value)?parseInt(value.slice(7),16)/255:1;color=value.slice(0,7);clearPreview();},dispose(){clearPreview();for(const name of ['sceneGraphChanged','objectChanged','objectAdded','objectRemoved'])editor.signals[name]?.remove(invalidate);viewport.removeEventListener('pointerdown',down,true);viewport.removeEventListener('pointermove',move,true);viewport.removeEventListener('pointerup',block,true);viewport.removeEventListener('click',block,true);viewport.removeEventListener('pointerleave',leave);cursor.remove()}};
}
