import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {captureSnapshot} from '../../public/cad-native/threejsview.mjs';
import {selectionGripCandidates} from '../../public/Three/js/DrawingSelectionGrips.mjs';
import {tracePaintFaces,createPaintTool,triangulatePaintRegion} from '../../public/cad-native/paint-tool.mjs';

describe('CAD export and selection fidelity',()=>{
 it('exports one original aligned MTEXT from multiple display rows',()=>{
  const root=new THREE.Group(),source={id:'notes',layerId:'notes',matrix:new THREE.Matrix4().toArray(),textStyle:{fontName:'times.ttf'},geometry:{kind:'MTEXT',text:'One\\PTwo',insertion:[20,30,0],height:4,attachment:3,rectangleWidth:60}};
  source.matrix=[1,0,0,100,0,1,0,200,0,0,1,0,0,0,0,1];
  for(const y of [0,-5]){const row=new THREE.Mesh(new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial());row.position.set(100,200+y,0);root.add(row);root.updateMatrixWorld(true);row.userData={cadLayerId:'notes',cadExportText:source,cadText:{...source},textColor:'#ffffff',cadSourceColor:'#ffffff',cadInitialWorld:row.matrixWorld.clone(),cadOriginalDisplayColor:0xffffff,cadOriginalStyle:{resolvedAci:7}};}
  const result=captureSnapshot(root,THREE);
  expect(result.entities).toHaveLength(1);expect(result.entities[0].geometry).toEqual(source.geometry);
  expect(result.entities[0].matrix).toEqual(source.matrix);expect(result.entities[0].textStyle.fontName).toBe('times.ttf');
  root.position.set(5,6,0);const moved=captureSnapshot(root,THREE).entities[0];expect(moved.matrix[3]).toBe(105);expect(moved.matrix[7]).toBe(206);
 });
 it('keeps source lineweight on recolour and exports white editor ink as ACI 7',()=>{
  const root=new THREE.Group(),style={aci:256,resolvedAci:12,lineweightCode:9,resolvedLineweightMm:.35,resolvedLinetypeHandle:'2A'};
  const line=(color)=>{const object=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3(1,0,0)]),new THREE.LineBasicMaterial({color}));object.userData={cadLayerId:'L',cadOriginalDisplayColor:0xcc0000,cadOriginalStyle:style,cadSourceColor:'#cc0000'};root.add(object);return object;};
  line(0xcc0000);line(0x00ff00);line(0xffffff);
  const styles=captureSnapshot(root,THREE).objects.map(o=>o.style);
  expect(styles[0]).toBe(style);
  expect(styles[1]).toEqual({lineweightCode:9,resolvedLineweightMm:.35,resolvedLinetypeHandle:'2A',rgb:0x00ff00});
  expect(styles[2]).toMatchObject({aci:7,resolvedAci:7,lineweightCode:9});expect(styles[2].rgb).toBeUndefined();
 });
 it('shows three arc grips and five circle grips, deduplicated and cached',()=>{
  const source=new THREE.Object3D();source.userData.entityType='ARC';
  const candidates=['center','endpoint','midpoint','endpoint','quadrant'].map((type,i)=>({sourceObject:source,type,point:new THREE.Vector3(i,0,0)}));
  const arc=selectionGripCandidates(candidates);expect(arc.map(p=>p.type)).toEqual(['endpoint','midpoint','endpoint']);expect(selectionGripCandidates(candidates)).toBe(arc);
  const circle=new THREE.Object3D();circle.userData.entityType='CIRCLE';
  const points=['center','quadrant','quadrant','quadrant','quadrant','endpoint'].map((type,i)=>({sourceObject:circle,type,point:new THREE.Vector3(i,0,0)}));points.push(points[1]);expect(selectionGripCandidates(points)).toHaveLength(5);
 });
 it('finds a closed face and its island among more than 4000 unrelated edges',()=>{
  const square=(x,y,s)=>[[[x,y],[x+s,y]],[[x+s,y],[x+s,y+s]],[[x+s,y+s],[x,y+s]],[[x,y+s],[x,y]]];
  const edges=[...square(0,0,10),...square(6,6,2),...Array.from({length:5000},(_,i)=>[[20+i*2,0],[21+i*2,1]])];
  const face=tracePaintFaces(edges,[2,2]);expect(face.outer).toHaveLength(4);expect(face.holes).toHaveLength(1);
  expect(tracePaintFaces(square(0,0,10).slice(0,3),[2,2])).toBeNull();
 });
 it('keeps island vertex indices correct when contours repeat their closing point',()=>{
  const region={outer:[[0,0],[20,0],[20,20],[0,20],[0,0]],holes:[[[2,2],[5,2],[5,5],[2,5],[2,2]],[[10,10],[14,10],[14,14],[10,14],[10,10]]]};
  const p=triangulatePaintRegion(region,THREE);let area=0;
  for(let i=0;i<p.length;i+=9)area+=Math.abs((p[i+3]-p[i])*(p[i+8]-p[i+2])-(p[i+6]-p[i])*(p[i+5]-p[i+2]))/2;
  expect(area).toBeCloseTo(400-9-16);
 });
 it('does not triangulate neighbouring cells as holes when they start on the outline',()=>{
  const paths=[[[0,0],[10,0],[10,10],[0,10],[0,0]],[[0,0],[-2,0],[-2,2],[0,2],[0,0]],[[3,3],[4,3],[4,4],[3,4],[3,3]]];
  const segments=paths.flatMap(path=>path.slice(1).map((p,i)=>[path[i],p]));
  const region=tracePaintFaces(segments,[5,5]);expect(region.holes).toHaveLength(1);
  const positions=triangulatePaintRegion(region,THREE);let area=0;
  for(let i=0;i<positions.length;i+=9)area+=Math.abs((positions[i+3]-positions[i])*(positions[i+8]-positions[i+2])-(positions[i+6]-positions[i])*(positions[i+5]-positions[i+2]))/2;
  expect(area).toBeCloseTo(99);
  for(let i=0;i<positions.length;i+=3){expect(positions[i]).toBeGreaterThanOrEqual(0);expect(positions[i]).toBeLessThanOrEqual(10);expect(positions[i+2]).toBeGreaterThanOrEqual(0);expect(positions[i+2]).toBeLessThanOrEqual(10);}
  const small=tracePaintFaces(segments,[-1,1]);expect(small.holes).toHaveLength(0);
  expect(small.outer.every(p=>p[0]>=-2&&p[0]<=0&&p[1]>=0&&p[1]<=2)).toBe(true);
 });
 it('closes sub-tolerance tessellation seams across grid buckets and at edge interiors',()=>{
  const edges=[[[0,0],[10,0]],[[10.0049,0],[10,10]],[[10,10.0051],[0,10]],[[0,10],[0,.0049]]];
  expect(tracePaintFaces(edges,[5,5],.01)?.outer).toHaveLength(4);
  // The divider ends 0.005 short of the horizontal boundary, between vertices.
  const divided=[[[0,0],[10,0]],[[10,0],[10,10]],[[10,10],[0,10]],[[0,10],[0,0]],[[5,.005],[5,10]]];
  const face=tracePaintFaces(divided,[2,5],.01);expect(face).not.toBeNull();expect(Math.max(...face.outer.map(p=>p[0]))).toBe(5);
  const open=[[[0,0],[10,0]],[[10,0],[10,10]],[[10,10],[0,10]],[[0,10],[0,.1]]];
  expect(tracePaintFaces(open,[5,5],.01)).toBeNull();
 });
 it('merges adjacent enclosed wedges into one island without triangle bridges',()=>{
  const paths=[[[0,0],[20,0],[20,20],[0,20],[0,0]],[[6,6],[10,6],[10,10],[6,10],[6,6]],[[8,6],[8,10]],[[6,8],[10,8]]];
  const segments=paths.flatMap(path=>path.slice(1).map((p,i)=>[path[i],p]));const region=tracePaintFaces(segments,[1,1]);
  expect(region.holes).toHaveLength(1);const p=triangulatePaintRegion(region,THREE);let area=0;
  for(let i=0;i<p.length;i+=9)area+=Math.abs((p[i+3]-p[i])*(p[i+8]-p[i+2])-(p[i+6]-p[i])*(p[i+5]-p[i+2]))/2;
  expect(area).toBeCloseTo(384);
 });
 it('ignores wires connecting islands and excludes nested inner rings from the holes',()=>{
  const rings=[[[0,0],[30,0],[30,20],[0,20],[0,0]],[[3,4],[9,4],[9,10],[3,10],[3,4]],[[4,5],[8,5],[8,9],[4,9],[4,5]],[[15,4],[21,4],[21,10],[15,10],[15,4]],[[9,4],[15,4]],[[21,10],[25,15]]];
  const segments=rings.flatMap(ring=>ring.slice(1).map((point,i)=>[ring[i],point]));const region=tracePaintFaces(segments,[1,1]);expect(region.holes).toHaveLength(2);
  const positions=triangulatePaintRegion(region,THREE);let area=0;
  for(let i=0;i<positions.length;i+=9)area+=Math.abs((positions[i+3]-positions[i])*(positions[i+8]-positions[i+2])-(positions[i+6]-positions[i])*(positions[i+5]-positions[i+2]))/2;
  expect(area).toBeCloseTo(600-36-36);
 });
 it('fills a LineLoop square with an orthographic camera and restores paint cursor state',async()=>{
  const listeners=new Map(),classNames=new Set(),node=()=>({style:{},append(){},remove(){},querySelector(){return {textContent:''}}});
  const previous=globalThis.document;globalThis.document={createElement:node};
  try{
   const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-10,10,10,-10,.1,100);camera.position.set(0,20,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
   scene.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-4,0,-4],[4,0,-4],[4,0,4],[-4,0,4]].map(v=>new THREE.Vector3(...v))),new THREE.LineBasicMaterial()));
   const commands=[],signal={add(){},remove(){}},editor={scene,camera,signals:{sceneGraphChanged:signal,objectChanged:signal,objectAdded:signal,objectRemoved:signal},execute(command){commands.push(command)}};
   const viewport={append(){},getBoundingClientRect:()=>({left:0,top:0,width:400,height:400}),classList:{toggle(name,on){on?classNames.add(name):classNames.delete(name)},remove(name){classNames.delete(name)}},addEventListener(name,fn){listeners.set(name,fn)},removeEventListener(){},querySelector(){return {style:{removeProperty(){}}}}};
   const paint=createPaintTool(editor,THREE,{AddObjectCommand:class{constructor(e,object,select){this.object=object;this.select=select}}},viewport,()=>{});paint.setActive(true);
   await listeners.get('pointerdown')({button:0,target:{tagName:'CANVAS'},clientX:200,clientY:200,preventDefault(){},stopImmediatePropagation(){}});
   expect(commands).toHaveLength(1);expect(commands[0].select).toBe(false);expect(commands[0].object.userData.fillRegion.outer).toHaveLength(4);expect(editor.cadPaintActive).toBe(true);
   paint.setActive(false);expect(classNames.size).toBe(0);paint.dispose();
  }finally{globalThis.document=previous;}
 });
});
