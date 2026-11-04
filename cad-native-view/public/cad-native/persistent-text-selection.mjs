import {buildSnapBoundsTree,querySnapBoundsFrustum} from '../Three/js/DrawingSnapBoundsTree.mjs';
import {getMeshBoundarySegments} from '../Three/js/DrawingSelectionGeometry.mjs';
// Logical labels remain selectable while their shared glyphs stay in GPU batches.
// Selection changes instance colors; it does not rebuild thousands of outlines.
export function attachTextSelection(root,manifest,THREE){
 const labels=manifest.textLabels||[];
 if(!labels.length)return;
 const batches=root.children.filter(o=>o.userData.cadPersistentText&&o.userData.cadLabelIds);
 if(!batches.length)return;
 const proxies=new Map(),members=new Map(),hiddenLabels=new Set(),exactProxies=new Map();
 let viewRevision=0,lastViewRevision=-1,lastWidth=0,lastHeight=0,tree=null,worker=null;
 const lastProjection=new THREE.Matrix4(),labelIds=labels.map((_,id)=>id);
 for(const batch of batches){
  batch.userData.cadBaseColors=batch.instanceColor.array.slice();
  batch.userData.cadSourceColors=batch.instanceColor.array.slice();
  batch.userData.cadSourceMatrices=batch.instanceMatrix.array.slice();
  batch.userData.cadSourceSlots=new Int32Array(batch.count);for(let i=0;i<batch.count;i++)batch.userData.cadSourceSlots[i]=i;
  batch.userData.cadVisibleSources=Array.from({length:batch.count},(_,i)=>i);
  const ids=batch.userData.cadLabelIds;
  for(let i=0;i<ids.length;i++){let list=members.get(ids[i]);if(!list)members.set(ids[i],list=[]);list.push([batch,i]);}
 }
 // Pick-only proxies: selection reads their geometry/bounds; the renderer skips
 // them (an opacity-0 material still cost one draw call per label ever queried).
 const material=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,visible:false});
 function proxy(id,exact=false){
  let object=proxies.get(id);const label=labels[id];
  if(!object){
   const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,1,2,0,2,3].flatMap(i=>label.corners[i]),3));
   object=new THREE.Mesh(geometry,material);object.name=label.text||label.entityType;
   const layer=(manifest.scene.layers||[]).find(value=>value.id===label.layerId);
   const flags=layer?.flags;
   const layerLocked=typeof flags==='object'?Boolean(flags?.locked):Boolean(Number(flags||0)&4);
   object.userData={cadSelectionOnly:true,cadTextLabelId:id,cadPersistentTextLabelId:id,cadDisplayOnly:true,locked:true,layerLocked,cadLayerId:label.layerId,entityType:label.entityType,
    drawingEntityId:label.id,handle:label.handle,text:label.text,cadTextCorners:label.corners,cadInstancePath:label.instancePath||[],odaDrawingRole:'text',cadSourceColor:label.color,
    cadText:{id:label.id,handle:label.handle,geometry:label.geometry,textStyle:label.textStyle||{},textFormat:label.textFormat,textIssues:label.textIssues||[],displayText:label.text}};
   object.raycast=()=>{};root.add(object);proxies.set(id,object);
  }
  if(exact&&!object.userData.cadExactPick){
   const positions=[],matrix=new THREE.Matrix4(),v=new THREE.Vector3();
   for(const [batch,index] of members.get(id)||[]){
    matrix.fromArray(batch.userData.cadSourceMatrices,index*16);const p=batch.geometry.attributes.position;
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(matrix);positions.push(v.x,v.y,v.z);}
   }
   object.geometry.dispose();object.geometry=new THREE.BufferGeometry();object.geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));object.userData.cadExactPick=true;
  }
  if(exact){
   exactProxies.delete(id);exactProxies.set(id,object);
   for(const [oldId,old] of exactProxies){
    if(exactProxies.size<=64)break;
    if(previous.has(oldId)||oldId===id)continue;
    old.geometry.dispose();old.geometry=new THREE.BufferGeometry();
    old.geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,1,2,0,2,3].flatMap(i=>labels[oldId].corners[i]),3));
    delete old.userData.cadExactPick;exactProxies.delete(oldId);
   }
  }
  object.updateWorldMatrix(true,false);return object;
 }
 const projection=new THREE.Matrix4(),point=new THREE.Vector3();
 const glyphContours=new WeakMap();
 function labelContour(id){
  const positions=[],matrix=new THREE.Matrix4(),v=new THREE.Vector3();
  for(const [batch,index] of members.get(id)||[]){
   let contour=glyphContours.get(batch.geometry);
   if(!contour){contour=getMeshBoundarySegments(batch.geometry)||[];glyphContours.set(batch.geometry,contour);}
   matrix.fromArray(batch.userData.cadSourceMatrices,index*16);
   for(let i=0;i<contour.length;i+=3){v.fromArray(contour,i).applyMatrix4(matrix);positions.push(v.x,v.y,v.z);}
  }
  return positions;
 }
 function materialize(object){
  const id=object.userData.cadTextLabelId,label=labels[id];if(!label||object.userData.layerLocked)return null;
  const positions=[],colors=[],matrix=new THREE.Matrix4(),v=new THREE.Vector3();
  for(const [batch,index] of members.get(id)||[]){
   matrix.fromArray(batch.userData.cadSourceMatrices,index*16);const p=batch.geometry.attributes.position;
   const color=batch.userData.cadBaseColors.subarray(index*3,index*3+3);
   for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(matrix);positions.push(v.x,v.y,v.z);colors.push(...color);}
  }
  const geometry=new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(positions,3)).setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('cadTextContourPosition',new THREE.Float32BufferAttribute(labelContour(id),3));
  const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,depthWrite:false}));mesh.userData={cadTextVector:true};
  const result=new THREE.Group();result.name=object.name;result.userData={...object.userData,drawType:'text',odaEditorCreated:true,cadDisplayOnly:false,locked:false,nativeTextSourceHandle:label.handle,nativeTextOriginalGeometry:label.geometry};
  delete result.userData.cadSelectionOnly;delete result.userData.cadTextLabelId;delete result.userData.cadExactPick;
  result.add(mesh);result.applyMatrix4(object.matrix);return result;
 }
 function query(rect,camera,exact=false){
  root.updateWorldMatrix(true,false);camera.updateMatrixWorld();projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
  const hits=[];
  for(const id of candidates(rect)){
   const membersForLabel=members.get(id);if(hiddenLabels.has(id)||!membersForLabel?.[0]?.[0].visible)continue;
   let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
   for(const corner of labels[id].corners){point.fromArray(corner).applyMatrix4(projection);const x=(point.x+1)/2,y=(1-point.y)/2;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
   if(maxX<rect.minX||minX>rect.maxX||maxY<rect.minY||minY>rect.maxY)continue;
   hits.push({id,distance:Math.hypot((minX+maxX-rect.minX-rect.maxX)/2,(minY+maxY-rect.minY-rect.maxY)/2)});
  }
  if(exact)hits.sort((a,b)=>a.distance-b.distance);
  return (exact?hits.slice(0,24):hits).map(hit=>proxy(hit.id,exact));
 }
 let previous=new Set();
 const outlines=new Map(),outlineMaterial=new THREE.LineBasicMaterial({color:0xff7a00,depthTest:false,depthWrite:false,toneMapped:false});
 function setLabelVisible(id,visible){
  id=Number(id);if(!members.has(id))return;
  if(visible){if(!hiddenLabels.delete(id))return;}else{if(hiddenLabels.has(id))return;hiddenLabels.add(id);}
  viewRevision++;
  if(!visible)for(const [batch,index] of members.get(id)){
   const slot=batch.userData.cadSourceSlots[index];if(slot>=0){batch.instanceMatrix.array.fill(0,slot*16,slot*16+16);batch.instanceMatrix.addUpdateRange(slot*16,16);batch.instanceMatrix.needsUpdate=true;}
  }
 }
 function highlight(objects){
  const selected=new Set(objects.filter(o=>o.userData.cadSelectionOnly).map(o=>o.userData.cadTextLabelId));
  const layers=new Set(objects.filter(o=>o.userData.cadPersistentText||o.userData.cadDisplayLayerSelection).map(o=>String(o.userData.cadDisplayLayerId??o.userData.cadLayerId)));
  if(layers.size)for(let id=0;id<labels.length;id++)if(layers.has(String(labels[id].layerId)))selected.add(id);
  for(const [id,line] of outlines)if(!selected.has(id)||hiddenLabels.has(id)){line.removeFromParent();line.geometry.dispose();outlines.delete(id);}
  for(const id of selected){
   if(outlines.has(id)||hiddenLabels.has(id))continue;
   const boundary=labelContour(id);if(!boundary.length)continue;
   const line=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(boundary,3)),outlineMaterial);
   line.userData={cadRole:'helper',cadTextSelectionOutline:true,cadTextLabelId:id};line.raycast=()=>{};line.renderOrder=1005;root.add(line);outlines.set(id,line);
  }
  previous=selected;
 }
 function candidates(rect){
  if(!tree)return labelIds;
  const dx=Math.max(1e-9,rect.maxX-rect.minX),dy=Math.max(1e-9,rect.maxY-rect.minY);
  const sx=1/dx,sy=1/dy,x=rect.minX+rect.maxX-1,y=1-rect.minY-rect.maxY;
  const crop=new THREE.Matrix4().set(sx,0,0,-x*sx,0,sy,0,-y*sy,0,0,1,0,0,0,0,1);
  const frustum=new THREE.Frustum().setFromProjectionMatrix(crop.multiply(projection));
  return querySnapBoundsFrustum(tree,labelIds,frustum);
 }
 function updateView(camera,width,height){
  root.updateWorldMatrix(true,false);camera.updateMatrixWorld(true);
  projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
  if(lastViewRevision===viewRevision && lastWidth===width && lastHeight===height && lastProjection.equals(projection))return;
  lastProjection.copy(projection);lastViewRevision=viewRevision;lastWidth=width;lastHeight=height;
  for(const batch of batches){
   for(const index of batch.userData.cadVisibleSources)batch.userData.cadSourceSlots[index]=-1;
   batch.userData.cadVisibleSources=[];batch.count=0;
  }
  let visible=0;
  for(const id of candidates({minX:0,minY:0,maxX:1,maxY:1})){
   const list=members.get(id);if(hiddenLabels.has(id)||!list?.[0]?.[0].visible)continue;
   let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
   for(const corner of labels[id].corners){point.fromArray(corner).applyMatrix4(projection);minX=Math.min(minX,point.x);maxX=Math.max(maxX,point.x);minY=Math.min(minY,point.y);maxY=Math.max(maxY,point.y);}
   if(maxX < -1 || minX > 1 || maxY < -1 || minY > 1)continue;
   // Measure the label's height edge, rather than its total sentence width.
   // Long subpixel annotations otherwise submitted thousands of unreadable glyphs.
   const lower=new THREE.Vector3().fromArray(labels[id].corners[0]).applyMatrix4(projection);
   const upper=new THREE.Vector3().fromArray(labels[id].corners[3]).applyMatrix4(projection);
   if(Math.hypot((upper.x-lower.x)*width/2,(upper.y-lower.y)*height/2)<1.25)continue;
   visible++;
   for(const [batch,index] of list){
    const slot=batch.count++;batch.userData.cadSourceSlots[index]=slot;batch.userData.cadVisibleSources.push(index);
    batch.instanceMatrix.array.set(batch.userData.cadSourceMatrices.subarray(index*16,index*16+16),slot*16);
    batch.instanceColor.array.set(batch.userData.cadSourceColors.subarray(index*3,index*3+3),slot*3);
   }
  }
  for(const batch of batches)if(batch.count){batch.instanceMatrix.addUpdateRange(0,batch.count*16);batch.instanceMatrix.needsUpdate=true;batch.instanceColor.addUpdateRange(0,batch.count*3);batch.instanceColor.needsUpdate=true;}
  root.userData.cadVisibleTextLabels=visible;
 }
 const bounds=new Float64Array(labels.length*6);
 for(let id=0;id<labels.length;id++){
  const box=new THREE.Box3();for(const corner of labels[id].corners)box.expandByPoint(new THREE.Vector3().fromArray(corner));
  bounds.set([box.min.x,box.min.y,box.min.z,box.max.x,box.max.y,box.max.z],id*6);
 }
 if(typeof Worker==='undefined')tree=buildSnapBoundsTree(bounds);
 else {
  worker=new Worker('/Three/js/DrawingSnapBoundsWorker.mjs',{type:'module'});
  worker.onmessage=({data})=>{if(!data.error){tree=data;viewRevision++;root.userData.cadRequestRender?.();}worker?.terminate();worker=null;};
  worker.onerror=()=>{worker?.terminate();worker=null;};worker.postMessage(bounds,[bounds.buffer]);
 }
 root.userData.cadTextSelection={query,highlight,setLabelVisible,updateView,materialize,invalidateView:()=>{viewRevision++;},dispose:()=>{worker?.terminate();worker=null;for(const line of outlines.values()){line.removeFromParent();line.geometry.dispose();}outlines.clear();outlineMaterial.dispose();},label:id=>labels[id],layer:id=>batches.filter(batch=>String(batch.userData.cadLayerId)===id)};
}
