import {describe,it,expect} from 'vitest';
import * as THREE from '../../public/Three/build/three.module.js';
import {createLargeEditOverlay} from '../../public/cad-native/large-edit-overlay.mjs';
import {createWorkspaceState} from '../../public/cad-native/workspace-state.mjs';

function setup(){
 const scene=new THREE.Scene();scene.userData.cadCoordinates={};
 const editor={scene,camera:new THREE.PerspectiveCamera(),addObject:o=>scene.add(o),selectObjects:()=>{},
  history:{clear(){}},deselect(){},signals:{sceneGraphChanged:{dispatch(){}},cameraChanged:{dispatch(){}}}};
 const tile=new THREE.Group();tile.position.set(300,0,700);tile.userData.locked=true;scene.add(tile);
 const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),new THREE.Vector3(10,0,0)]),new THREE.LineBasicMaterial({color:0xff0000}));
 line.userData={cadEntityId:'e1',cadDisplayOnly:true,cadLayerId:'layer',handle:'AB',cadSourceEntity:{handle:'AB',instancePath:[]},layerLocked:false};tile.add(line);
 const overlay=createLargeEditOverlay(editor,THREE);overlay.bind(tile,'tile-0001');
 return {editor,tile,line,overlay};
}
describe('large drawing editable copies',()=>{
 it('keeps world geometry, clones buffers, and suppresses reloaded source fragments',()=>{
  const {editor,tile,line,overlay}=setup();line.updateWorldMatrix(true,false);
  const before=new THREE.Vector3().fromBufferAttribute(line.geometry.attributes.position,1).applyMatrix4(line.matrixWorld);
  const [copy]=overlay.prepare([line]);copy.updateWorldMatrix(true,true);
  const child=copy.children[0];
  expect(new THREE.Vector3().fromBufferAttribute(child.geometry.attributes.position,1).applyMatrix4(child.matrixWorld).distanceTo(before)).toBeLessThan(1e-9);
  expect(child.geometry).not.toBe(line.geometry);expect(child.material).not.toBe(line.material);
  expect(line.visible).toBe(false);expect(copy.parent).toBe(editor.scene);
  tile.removeFromParent();const replacement=new THREE.Group();replacement.add(line.clone());editor.scene.add(replacement);overlay.bind(replacement,'tile-0001');
  expect(replacement.children[0].visible).toBe(false);expect(copy.visible).toBe(true);
 });
 it('saves edited copies and source tombstones across a fresh workspace',async()=>{
  const first=setup(),workspace=createWorkspaceState(first.editor,THREE);workspace.reset();
  const [copy]=first.overlay.prepare([first.line]);copy.position.x+=5;
  const saved=workspace.capture();expect(saved.largeSuppressedKeys).toEqual(['tile-0001:e1']);
  expect(saved.largeSourceIdentities['tile-0001:e1']).toEqual({handle:'AB',instancePath:[]});
  const second=setup(),fresh=createWorkspaceState(second.editor,THREE);fresh.reset();await fresh.restore(saved);second.overlay.sync();
  expect(second.line.visible).toBe(false);
  const edited=second.editor.scene.children.find(o=>o.userData.odaEditorCreated);
  expect(edited.position.x).toBe(copy.position.x);
  edited.removeFromParent();const removed=fresh.capture();expect(removed.largeSuppressedKeys).toEqual(['tile-0001:e1']);
 });
 it('retains genuine native layer locks',()=>{
  const {line,overlay}=setup();line.userData.layerLocked=true;
  expect(()=>overlay.prepare([line])).toThrow('source layer is locked');expect(line.visible).toBe(true);
 });
});
