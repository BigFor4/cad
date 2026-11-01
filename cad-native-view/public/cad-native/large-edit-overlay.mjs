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
  editor.scene.traverse(o=>{
   if(o.userData.cadDisplayOnly&&hidden.has(o.userData.cadLargeSourceKey))o.visible=false;
  });
 }
 function prepare(objects){
  const hidden=suppressed(),promoted=new Map(),next=[];
  for(const object of objects){
   const key=object.userData.cadLargeSourceKey;
   if(!key||!object.userData.cadDisplayOnly||object.userData.cadSelectionOnly){next.push(object);continue;}
   if(object.userData.layerLocked)throw Error('The source layer is locked.');
   if(promoted.has(key)){next.push(promoted.get(key));continue;}
   let tile=object.parent;
   while(tile&&!tile.userData.cadLargeTileName)tile=tile.parent;
   if(!tile)throw Error('Zoom in to load editable entity geometry.');
   const members=[];
   tile.traverse(o=>{if(o.geometry&&o.userData.cadLargeSourceKey===key)members.push(o);});
   const group=new THREE.Group();group.name=object.name||object.userData.handle||'CAD entity';
   group.userData={cadLayerId:object.userData.cadLayerId,layer:object.userData.layer,
    handle:object.userData.handle,entityType:object.userData.entityType,cadLargeSourceKey:key,
    odaEditorCreated:true,layerLocked:false,locked:false};
   tile.updateWorldMatrix(true,true);
   for(const member of members){
    const clone=member.clone(false);
    clone.geometry=member.geometry.clone();
    const materials=Array.isArray(member.material)?member.material:[member.material];
    const copies=materials.map(m=>m?.clone());clone.material=Array.isArray(member.material)?copies:copies[0];
    Object.assign(clone.userData,{cadDisplayOnly:false,locked:false,layerLocked:false,odaEditorCreated:true});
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
   editor.addObject(group);group.updateWorldMatrix(true,true);
   hidden.add(key);
   const identities=editor.scene.userData.cadLargeSourceIdentities||={};
   if(object.userData.cadLargeSourceIdentity)identities[key]=object.userData.cadLargeSourceIdentity;
   promoted.set(key,group);next.push(group);
  }
  editor.scene.userData.cadLargeSuppressedKeys=[...hidden];sync();
  const unique=[...new Set(next)];
  if(unique.some((o,i)=>o!==objects[i])||unique.length!==objects.length)editor.selectObjects(unique);
  return unique;
 }
 return {bind,sync,prepare};
}
