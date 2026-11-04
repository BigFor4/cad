import {expect,it} from 'vitest';
import {OrthographicCamera} from '../../public/Three/build/three.module.js';
import {buildSnapBoundsTree,querySnapBoundsTree} from '../../public/Three/js/DrawingSnapBoundsTree.mjs';
import {resolveDrawingFontStyle} from '../../public/Three/js/TextFontFamilies.mjs';

it('bounds tree preserves nearby sources while rejecting distant branches',()=>{
 const boxes=new Float64Array(6000),sources=Array.from({length:1000},(_,i)=>({id:i}));
 for(let i=0;i<1000;i++)boxes.set([i*10,0,-1,i*10+1,1,1],i*6);
 const tree=buildSnapBoundsTree(boxes),camera=new OrthographicCamera(-100,100,100,-100,.1,1000);
 camera.position.set(0,100,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
 const view={camera,viewportRectCss:{left:0,top:0,width:1000,height:1000}};
 const hits=querySnapBoundsTree(tree,sources,{x:500,y:500},view,13);
 expect(hits.map(v=>v.id)).toContain(0);
 expect(hits.length).toBeLessThan(32);
 expect(hits.map(v=>v.id)).toEqual([...hits.map(v=>v.id)].sort((a,b)=>a-b));
 expect(querySnapBoundsTree(buildSnapBoundsTree(new Float64Array()),[],{x:500,y:500},view,13)).toEqual([]);
});

it('imported font names retain weight and the appropriate fallback family',()=>{
 expect(resolveDrawingFontStyle('C:\\fonts\\timesbi.ttf')).toEqual({fontFamily:'Times New Roman',fontWeight:'bold',fontStyle:'italic'});
 expect(resolveDrawingFontStyle('TAHOMABD.TTF')).toEqual({fontFamily:'Noto Sans',fontWeight:'bold',fontStyle:'normal'});
 expect(resolveDrawingFontStyle('Cambria')).toEqual({fontFamily:'Times New Roman',fontWeight:'normal',fontStyle:'normal'});
 expect(resolveDrawingFontStyle('uv-abc.shx')).toBe(null);
});
import {displayedCurveSnaps} from '../../public/Three/js/DrawingDisplayedCurveSnaps.mjs';
import {BufferGeometry,Float32BufferAttribute,Line,LineBasicMaterial,Matrix4} from '../../public/Three/build/three.module.js';
import {nativeGeometrySnapData} from '../../public/Three/js/DrawingEntityDescriptor.mjs';
import {activeEditorCommand} from './editorActivity';

it('legacy circle and arc vertices produce five and three grip points',()=>{
 const curve=(kind,sweep)=>{const values=[];for(let i=0;i<=96;i++){const a=sweep*i/96;values.push(10+20*Math.cos(a),30+20*Math.sin(a),0);}const source=new Line(new BufferGeometry().setAttribute('position',new Float32BufferAttribute(values,3)),new LineBasicMaterial());source.userData.entityType=kind;return source;};
 const circle=displayedCurveSnaps(curve('CIRCLE',Math.PI*2));
 expect(circle.points.map(p=>p.type)).toEqual(['center','quadrant','quadrant','quadrant','quadrant']);
 expect(circle.points[0].localPoint.x).toBeCloseTo(10,4);expect(circle.points[0].localPoint.y).toBeCloseTo(30,4);
 const arc=displayedCurveSnaps(curve('ARC',Math.PI));expect(arc.points.map(p=>p.type)).toEqual(['endpoint','midpoint','endpoint']);
 expect(arc.points[1].localPoint.x).toBeCloseTo(10,4);expect(arc.points[1].localPoint.y).toBeCloseTo(50,4);
});

it('native arcs have only start, midpoint and end while circles have five points',()=>{
 const source=new Line(new BufferGeometry(),new LineBasicMaterial());
 source.userData.drawingDescriptor={source:{handle:'A',instancePath:[]},sceneToLocal:new Matrix4().toArray(),geometry:{kind:'arc',center:{x:0,y:0,z:0},start:{x:10,y:0,z:0},sweep:Math.PI,normal:[0,0,1]}};
 expect(nativeGeometrySnapData(source).points.map(p=>p.type)).toEqual(['endpoint','endpoint','midpoint']);
 source.userData.drawingDescriptor.geometry={kind:'circle',center:{x:0,y:0,z:0},radius:10,normal:[0,0,1]};
 expect(nativeGeometrySnapData(source).points.map(p=>p.type)).toEqual(['center','quadrant','quadrant','quadrant','quadrant']);
 expect(activeEditorCommand({activeCommand:'MOVE',pendingCommand:'',mode:'select'})).toBe('MOVE');
 expect(activeEditorCommand({pendingCommand:'',mode:'polyline'})).toBe('PLINE');
});
import {attachTextSelection} from '../../public/cad-native/persistent-text-selection.mjs';
import * as THREE from '../../public/Three/build/three.module.js';

it('viewport culling packs glyphs while preserving picking, colors and hidden labels',()=>{
 const root=new THREE.Group(),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,5,0,0,0,10,0],3));
 const batch=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial(),2);
 batch.setMatrixAt(0,new THREE.Matrix4());batch.setMatrixAt(1,new THREE.Matrix4().makeTranslation(1000,0,0));batch.setColorAt(0,new THREE.Color(0xffffff));batch.setColorAt(1,new THREE.Color(0x00ff00));batch.userData={cadPersistentText:true,cadLabelIds:[0,1],cadLayerId:'L'};root.add(batch);
 const labels=[0,1000].map((x,i)=>({id:'text'+i,handle:String(i),text:'A',entityType:'TEXT',layerId:'L',corners:[[x,0,0],[x+5,0,0],[x+5,10,0],[x,10,0]],geometry:{kind:'TEXT'}}));
 attachTextSelection(root,{textLabels:labels,scene:{layers:[{id:'L'}]}},THREE);
 const api=root.userData.cadTextSelection,camera=new THREE.OrthographicCamera(-50,50,50,-50,.1,1000);
 camera.position.set(0,0,100);camera.lookAt(0,0,0);camera.updateMatrixWorld();api.updateView(camera,1000,1000);expect(batch.count).toBe(1);
 camera.position.x=1000;camera.lookAt(1000,0,0);camera.updateMatrixWorld();api.updateView(camera,1000,1000);expect(batch.count).toBe(1);expect(batch.instanceMatrix.array[12]).toBe(1000);
 camera.position.x=0;camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const picked=api.query({minX:.49,minY:.39,maxX:.56,maxY:.51},camera,true);expect(picked).toHaveLength(1);
 picked[0].geometry.computeBoundingBox();expect(picked[0].geometry.boundingBox.max.x).toBe(5);
 api.highlight(picked);expect(batch.instanceColor.array[0]).toBe(0);expect(batch.instanceColor.array[1]).toBe(1);
 api.updateView(camera,1000,1000);expect(Array.from(batch.instanceColor.array.slice(0,3))).toEqual([1,1,1]);
 const outline=root.children.find(o=>o.userData.cadTextSelectionOutline);expect(outline.isLineSegments).toBe(true);expect(outline.geometry.attributes.position.count).toBe(6);
 api.highlight([]);expect(root.children.some(o=>o.userData.cadTextSelectionOutline)).toBe(false);
 api.setLabelVisible(0,false);api.updateView(camera,1000,1000);expect(batch.count).toBe(0);
 api.setLabelVisible(0,true);api.updateView(camera,1000,1000);expect(batch.count).toBe(1);
 api.dispose();
});
