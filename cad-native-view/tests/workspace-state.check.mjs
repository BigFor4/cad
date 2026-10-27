import assert from 'node:assert/strict';
import * as T from '../public/Three/build/three.module.js';
import {createWorkspaceState} from '../public/cad-native/workspace-state.mjs';
function editor(){const scene=new T.Scene(),root=new T.Group();scene.add(root);root.name='Drawing';for(let i=0;i<2;i++){const mesh=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffffff}));mesh.name='base'+i;root.add(mesh)}return {scene,camera:new T.PerspectiveCamera(),history:{clear(){}},deselect(){},signals:{sceneGraphChanged:{dispatch(){}},cameraChanged:{dispatch(){}}}};}
const a=editor(),state=createWorkspaceState(a,T);state.reset();const original=a.scene.children[0].children[0],deleted=a.scene.children[0].children[1];
original.position.x=6;original.material.color.setHex(0x123456);original.userData.textColor='#123456';original.geometry.attributes.position.setX(0,7);
deleted.removeFromParent();const group=new T.Group();group.name='New group';a.scene.add(group);group.add(original);const added=new T.Mesh(new T.SphereGeometry(1,8,8),new T.MeshBasicMaterial({color:0xabcdef}));added.name='New fill';added.userData.editData={points:[new T.Vector3(1,2,3),new T.Vector3(4,5,6)]};group.add(added);
const saved=JSON.parse(JSON.stringify(state.capture())),b=editor(),restore=createWorkspaceState(b,T);restore.reset();await restore.restore(saved);
const found=b.scene.getObjectByName('base0');assert.equal(found.position.x,6);assert.equal(found.material.color.getHex(),0x123456);assert.equal(found.geometry.attributes.position.getX(0),7);assert.equal(found.parent.name,'New group');assert.equal(b.scene.getObjectByName('base1'),undefined);assert.equal(b.scene.getObjectByName('New fill').userData.editData.points[0].isVector3,true);
assert.deepEqual(JSON.parse(JSON.stringify(restore.capture())).removed,saved.removed);
console.log('Workspace reload: transforms, colors, geometry, grouping, deletion and editable points passed');
