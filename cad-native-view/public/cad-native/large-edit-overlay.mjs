// Promote only entities being edited. Immutable streamed tiles can still be
// evicted; authored copies and their source suppression survive zoom and Save.
export function createLargeEditOverlay(editor, THREE) {
 const suppressed=()=>new Set(editor.scene.userData.cadLargeSuppressedKeys||[]);
 function bind(root,name){
  root.userData.cadLargeTileName=name;
  const hidden=suppressed();
  root.traverse(o=>{
   if(!o.geometry||!o.userData.cadEntityId)return;
   o.userData.cadLargeSourceKey=name+':'+o.userData.cadEntityId;
   const source=o.userData.cadSourceEntity;
   if(source?.handle)o.userData.cadLargeSourceIdentity={handle:source.handle,instancePath:source.instancePath||[]};
   if(hidden.has(o.userData.cadLargeSourceKey))o.visible=false;
  });
 }
 function sync(){
  const hidden=suppressed();
  // Runs on every scene change: nothing is suppressed in ordinary drawings.
  if(!hidden.size)return;
  editor.scene.traverse(o=>{
   if(o.userData.cadDisplayOnly&&hidden.has(o.userData.cadLargeSourceKey)){
    if(o.odaMergedRecord)o.odaMergedRecord.setVisible(false);
    o.visible=false;
   }
  });
 }
 function prepare(objects){
  const hidden=suppressed(),promoted=new Map(),next=[],tileMembers=new Map(),additions=[];
  for(const object of objects){
   const key=object.userData.cadLargeSourceKey;
   if(!key||!object.userData.cadDisplayOnly||object.userData.cadSelectionOnly){next.push(object);continue;}
   if(object.userData.layerLocked)throw Error('The source layer is locked.');
   if(promoted.has(key)){next.push(promoted.get(key));continue;}
   let tile=object.parent;
   while(tile&&!tile.userData.cadLargeTileName)tile=tile.parent;
   if(!tile)throw Error('Zoom in to load editable entity geometry.');
   let byKey=tileMembers.get(tile);
   if(!byKey){
    byKey=new Map();tile.updateWorldMatrix(true,true);
    tile.traverse(o=>{const sourceKey=o.userData.cadLargeSourceKey;if(!o.geometry||!sourceKey)return;if(!byKey.has(sourceKey))byKey.set(sourceKey,[]);byKey.get(sourceKey).push(o);});
    tileMembers.set(tile,byKey);
   }
   const members=byKey.get(key)||[];
   const group=new THREE.Group();group.name=object.name||object.userData.handle||'CAD entity';
   group.userData={cadLayerId:object.userData.cadLayerId,layer:object.userData.layer,
    handle:object.userData.handle,entityType:object.userData.entityType,cadLargeSourceKey:key,
    cadInstancePath:object.userData.cadInstancePath,cadSourceEntity:object.userData.cadSourceEntity,
    odaEditorCreated:true,layerLocked:false,locked:false};
   for(const member of members){
    const clone=member.clone(false);
    clone.geometry=member.geometry.clone();
    const original=member.odaMergedOriginalMaterial || member.material;
    const materials=Array.isArray(original)?original:[original];
    const copies=materials.map(m=>m?.clone());clone.material=Array.isArray(member.material)?copies:copies[0];
    Object.assign(clone.userData,{cadDisplayOnly:false,locked:false,layerLocked:false,odaEditorCreated:true});
    clone.visible=true;
    delete clone.userData.cadRole;
    member.matrixWorld.decompose(clone.position,clone.quaternion,clone.scale);
    if(member.userData.cadSourceEntity?.geometry){
     clone.userData.cadAnalytic=member.userData.cadSourceEntity;
     clone.userData.cadInitialWorld=member.matrixWorld.clone();
    }
    group.add(clone);
   }
   const center=new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
   group.position.copy(center);for(const child of group.children)child.position.sub(center);
   additions.push({object:group});
   hidden.add(key);
   const identities=editor.scene.userData.cadLargeSourceIdentities||={};
   if(object.userData.cadLargeSourceIdentity)identities[key]=object.userData.cadLargeSourceIdentity;
   promoted.set(key,group);next.push(group);
  }
  if(additions.length){
   editor.beginTextSnapBatch?.();
   try { if(editor.addObjects)editor.addObjects(additions); else for(const {object} of additions)editor.addObject(object); }
   finally { editor.endTextSnapBatch?.({}); }
   for(const {object} of additions)object.updateWorldMatrix(true,true);
  }
  editor.scene.userData.cadLargeSuppressedKeys=[...hidden];sync();
  if(additions.length)editor.signals.sceneGraphChanged.dispatch();
  const unique=[...new Set(next)];
  if(unique.some((o,i)=>o!==objects[i])||unique.length!==objects.length)editor.selectObjects(unique);
  return unique;
 }
 return {bind,sync,prepare};
}
