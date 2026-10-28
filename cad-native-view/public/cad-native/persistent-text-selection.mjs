// Logical labels remain selectable while their shared glyphs stay in GPU batches.
// Selection changes instance colors; it does not rebuild thousands of outlines.
export function attachTextSelection(root,manifest,THREE){
 const labels=manifest.textLabels||[];
 if(!labels.length)return;
 const batches=root.children.filter(o=>o.userData.cadPersistentText&&o.userData.cadLabelIds);
 if(!batches.length)return;
 const proxies=new Map(),members=new Map();
 for(const batch of batches){
  batch.userData.cadBaseColors=batch.instanceColor.array.slice();
  const ids=batch.userData.cadLabelIds;
  for(let i=0;i<ids.length;i++){let list=members.get(ids[i]);if(!list)members.set(ids[i],list=[]);list.push([batch,i]);}
 }
 const material=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide});
 function proxy(id,exact=false){
  let object=proxies.get(id);const label=labels[id];
  if(!object){
   const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,1,2,0,2,3].flatMap(i=>label.corners[i]),3));
   object=new THREE.Mesh(geometry,material);object.name=label.text||label.entityType;
   object.userData={cadSelectionOnly:true,cadTextLabelId:id,cadDisplayOnly:true,locked:true,cadLayerId:label.layerId,entityType:label.entityType,
    drawingEntityId:label.id,handle:label.handle,text:label.text,cadInstancePath:label.instancePath||[],odaDrawingRole:'text',cadSourceColor:label.color,cadText:{geometry:label.geometry,displayText:label.text}};
   object.raycast=()=>{};root.add(object);proxies.set(id,object);
  }
  if(exact&&!object.userData.cadExactPick){
   const positions=[],matrix=new THREE.Matrix4(),v=new THREE.Vector3();
   for(const [batch,index] of members.get(id)||[]){
    batch.getMatrixAt(index,matrix);const p=batch.geometry.attributes.position;
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(matrix);positions.push(v.x,v.y,v.z);}
   }
   object.geometry.dispose();object.geometry=new THREE.BufferGeometry();object.geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));object.userData.cadExactPick=true;
  }
  object.updateWorldMatrix(true,false);return object;
 }
 const projection=new THREE.Matrix4(),point=new THREE.Vector3();
 function query(rect,camera,exact=false){
  root.updateWorldMatrix(true,false);camera.updateMatrixWorld();projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
  const hits=[];
  for(let id=0;id<labels.length;id++){
   const membersForLabel=members.get(id);if(!membersForLabel?.[0]?.[0].visible)continue;
   let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
   for(const corner of labels[id].corners){point.fromArray(corner).applyMatrix4(projection);const x=(point.x+1)/2,y=(1-point.y)/2;minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
   if(maxX<rect.minX||minX>rect.maxX||maxY<rect.minY||minY>rect.maxY)continue;
   hits.push({id,distance:Math.hypot((minX+maxX-rect.minX-rect.maxX)/2,(minY+maxY-rect.minY-rect.maxY)/2)});
  }
  if(exact)hits.sort((a,b)=>a.distance-b.distance);
  return (exact?hits.slice(0,24):hits).map(hit=>proxy(hit.id,exact));
 }
 let previous=new Set();
 function highlight(objects){
  const selected=new Set(objects.filter(o=>o.userData.cadSelectionOnly).map(o=>o.userData.cadTextLabelId));
  const layers=new Set(objects.filter(o=>o.userData.cadPersistentText).map(o=>String(o.userData.cadLayerId)));
  for(const batch of batches){
   const colors=batch.instanceColor.array,base=batch.userData.cadBaseColors,ids=batch.userData.cadLabelIds;
   const all=layers.has(String(batch.userData.cadLayerId));let changed=false;
   for(let i=0;i<ids.length;i++){
    const picked=all||selected.has(ids[i]),old=previous.has(ids[i]);
    if(!picked&&!old&&!batch.userData.cadLayerHighlighted)continue;
    const k=i*3;colors[k]=picked?1:base[k];colors[k+1]=picked ? .19461783 : base[k+1];colors[k+2]=picked?0:base[k+2];changed=true;
   }
   batch.userData.cadLayerHighlighted=all;
   if(changed)batch.instanceColor.needsUpdate=true;
  }
  previous=selected;
 }
 root.userData.cadTextSelection={query,highlight,layer:id=>batches.filter(batch=>String(batch.userData.cadLayerId)===id)};
}
