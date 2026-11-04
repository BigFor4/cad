import {describe,it,expect} from 'vitest';
import * as THREE from '../../public/Three/build/three.module.js';
import {optimizeDrawingScene} from '../../public/Three/js/DrawingRenderBatches.mjs';
import {captureSnapshot} from '../../public/cad-native/threejsview.mjs';

function drawing(count){
 const root=new THREE.Group(),material=new THREE.LineBasicMaterial({color:0xcc0000});
 for(let i=0;i<count;i++){
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(i,0,0),new THREE.Vector3(i,1,0)]),material);
  line.userData={cadLayerId:'L',cadOriginalDisplayColor:0xcc0000,cadOriginalStyle:{aci:12},cadSourceColor:'#cc0000'};root.add(line);
 }
 const wide=root.children[0];wide.add(Object.assign(new THREE.Mesh(),{userData:{cadRole:'helper'}}));
 return root;
}

describe('CAD render batches',()=>{
 it('merges static entities into one draw while sources stay editable and exportable',async()=>{
  const root=drawing(50),signals=new Proxy({},{get:()=>({add(){}})});
  await optimizeDrawingScene({signals},root,()=>{},{canBatch:object=>!object.children.length,renderOrder:()=>1});
  const batches=root.children.filter(object=>object.userData.odaMergedRender);
  // Tile-local batches (16 cells across the drawing) keep frustum culling useful.
  expect(batches.length).toBeLessThanOrEqual(16);
  // A tile holding a single entity is left as is; nothing to merge there.
  expect(batches.reduce((count,batch)=>count+batch.odaMergeSources.length,0)).toBeGreaterThanOrEqual(45);
  const source=root.children[1];
  expect(source.visible).toBe(false);expect(source.odaMergedRecord.visible).toBe(true);
  expect(root.children[0].odaMergedRecord).toBeUndefined();
  source.odaMergedRecord.setVisible(false);
  expect(source.odaMergedRecord.renderObject.geometry.getAttribute('odaVisibility').array[source.odaMergedRecord.vertexOffset]).toBe(0);
  source.position.x=10;
  const snapshot=captureSnapshot(root,THREE);
  expect(snapshot.objects).toHaveLength(50);
  const exported=snapshot.objects.find(object=>object.id===source.uuid);
  expect(exported.visible).toBe(false);
  expect(exported.matrix[12]).toBe(10);
  expect(snapshot.objects.filter(object=>object.visible)).toHaveLength(49);
 });
});
