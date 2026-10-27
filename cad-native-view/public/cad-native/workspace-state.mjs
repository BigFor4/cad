// Persist edits as a version-bound overlay. Original CAD buffers stay in the
// source artifact; only changed geometry and new objects need serialization.
export function createWorkspaceState(editor, THREE) {
 const baseline=new Map(),objects=new Map(); let index=0;
 const fields=['color','lineColor','textColor','text','richText','textSize','fontFamily','fontWeight','fontStyle','lineWidth','nativeTextPropertyEdits','editData','nativeTextFrame','nativeTextSourceHandle','nativeTextSourceType','nativeTextOriginalGeometry','nativeTextInitialFrame','cadTreePath'];
 const copy=value=>JSON.parse(JSON.stringify(value));
 const key=o=>o===editor.scene?'scene':o.userData.workspaceKey;
 const ignored=o=>o.userData.cadRole==='helper'||o.userData.textBoxFrame||o.userData.markupTextOutline||o.isTransformControls;
 function geometryKey(g){if(!g)return '';let hash=2166136261;for(const a of [...Object.values(g.attributes),...(g.index?[g.index]:[])]){const bytes=new Uint8Array(a.array.buffer,a.array.byteOffset,a.array.byteLength);for(let i=0;i<bytes.length;i++)hash=Math.imul(hash^bytes[i],16777619);}return g.uuid+':'+(hash>>>0);}
 function state(o){o.updateMatrix();return {parent:key(o.parent),matrix:o.matrix.toArray(),auto:o.matrixAutoUpdate,visible:o.visible,colors:(Array.isArray(o.material)?o.material:o.material?[o.material]:[]).map(m=>m.color?.getHex()??null),data:Object.fromEntries(fields.filter(f=>o.userData[f]!==undefined).map(f=>[f,copy(o.userData[f])]))};}
 function reset(){baseline.clear();objects.clear();index=0;editor.scene.traverse(o=>{if(o===editor.scene)return;o.userData.workspaceKey='base:'+(index++);objects.set(key(o),o);});for(const [k,o] of objects)baseline.set(k,{state:JSON.stringify(state(o)),geometry:geometryKey(o.geometry)});}
 function capture(){const present=new Set(),changes=[],added=[];editor.scene.traverse(o=>{if(o===editor.scene||ignored(o))return;o.userData.workspaceKey ||= 'added:'+o.uuid;});editor.scene.traverse(o=>{
  if(o===editor.scene||ignored(o))return;const k=key(o),base=baseline.get(k);present.add(k);const current=state(o);
  if(base){const changedGeometry=geometryKey(o.geometry)!==base.geometry;if(JSON.stringify(current)!==base.state||changedGeometry)changes.push({key:k,...current,...(changedGeometry?{geometry:new THREE.BufferGeometry().copy(o.geometry).toJSON()}: {})});}
  else {const children=o.children;o.children=[];try{const json=o.toJSON();added.push({key:k,...current,json,sources:o.odaImportedTextEdit?.sources?.map(key).filter(Boolean)});}finally{o.children=children;}}
 });return {schemaVersion:'cad-workspace-v1',changes,added,removed:[...baseline.keys()].filter(k=>!present.has(k)&&!ignored(objects.get(k))),camera:{position:editor.camera.position.toArray(),quaternion:editor.camera.quaternion.toArray(),up:editor.camera.up.toArray(),zoom:editor.camera.zoom},layerVisibility:copy(editor.scene.userData.cadNodeVisibility||{})};}
 async function restore(doc){if(doc?.schemaVersion!=='cad-workspace-v1'||!Array.isArray(doc.changes)||!Array.isArray(doc.added)||!Array.isArray(doc.removed))throw Error('Invalid saved drawing.');
  const map=new Map(objects);map.set('scene',editor.scene);const loader=new THREE.ObjectLoader();
  for(const entry of doc.added){if(typeof entry.key!=='string'||map.has(entry.key))throw Error('Duplicate saved object.');const object=await loader.parseAsync(entry.json);object.userData.workspaceKey=entry.key;map.set(entry.key,object);}
  const records=[...doc.changes,...doc.added];
  for(const entry of records){const object=map.get(entry.key),parent=map.get(entry.parent);if(!object||!parent||object===editor.scene)throw Error('Saved object is unavailable.');for(let p=parent;p;p=p.parent)if(p===object)throw Error('Invalid saved hierarchy.');parent.add(object);object.matrix.fromArray(entry.matrix);object.matrix.decompose(object.position,object.quaternion,object.scale);object.matrixAutoUpdate=entry.auto!==false;object.visible=entry.visible!==false;
   if(entry.geometry)object.geometry=new THREE.BufferGeometryLoader().parse(entry.geometry);
   for(const f of fields)delete object.userData[f];Object.assign(object.userData,entry.data);
   if(object.userData.editData?.points)object.userData.editData.points=object.userData.editData.points.map(p=>new THREE.Vector3(p.x,p.y,p.z));
   const materials=(Array.isArray(object.material)?object.material:object.material?[object.material]:[]).map((m,i)=>{m=m.clone();if(entry.colors[i]!==null&&entry.colors[i]!==undefined)m.color?.setHex(entry.colors[i]);return m});if(materials.length)object.material=Array.isArray(object.material)?materials:materials[0];
   if(entry.sources?.length)object.odaImportedTextEdit={sources:entry.sources.map(k=>map.get(k)).filter(Boolean)};
  }
  for(const k of doc.removed)map.get(k)?.removeFromParent();
  editor.scene.userData.cadNodeVisibility=doc.layerVisibility||{};
  if(doc.camera){editor.camera.position.fromArray(doc.camera.position);editor.camera.quaternion.fromArray(doc.camera.quaternion);editor.camera.up.fromArray(doc.camera.up);editor.camera.zoom=doc.camera.zoom;editor.camera.updateProjectionMatrix();editor.camera.updateMatrixWorld(true);}
  editor.scene.updateMatrixWorld(true);editor.history.clear();editor.deselect();editor.signals.sceneGraphChanged.dispatch();editor.signals.cameraChanged.dispatch(editor.camera);
 }
 return {reset,capture,restore};
}
