import {expect,test} from '@playwright/test';
function nativePacket(overview:boolean){
 const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
 const manifest={schemaVersion:'threejsview-v1',coordinates:{origin:[0,0,0],viewToWcs:identity},scene:{source:{format:'DWG'},layers:[{id:'A',name:'Native layer',sourceEntityCount:1}],units:{unit:'mm'},entities:overview?[]:[{id:'line',handle:'AB',layerId:'A',nativeType:'LINE',instancePath:['block'],matrix:identity,geometry:{kind:'LINE',start:[-50,0,0],end:[50,0,0]}}]},objects:[{id:'display',entityId:'line',layerId:'A',kind:'LineSegments',visible:true,positions:{type:'Float32Array',offset:0,length:6,itemSize:3},style:{rgb:0xffffff},...(overview?{role:'overview',tileId:'tile.cadview'}:{})}],fonts:[],texts:[],snapData:{entities:[]},...(overview?{largeDisplay:{sourceEntities:1,tiles:[{name:'tile.cadview',count:1,bounds:[[-50,-10,0],[50,10,0]]}]}}:{})};
 const json=Buffer.from(JSON.stringify(manifest)),head=Buffer.alloc(12),data=Buffer.alloc(24);head.write('CADVIEW1');head.writeUInt32LE(json.length,8);[-50,0,0,50,0,0].forEach((v,i)=>data.writeFloatLE(v,i*4));return Buffer.concat([head,json,Buffer.alloc(-json.length&3),data]);
}

test('a snap grip promotes a locked streamed layer and moves it with undo',async({page},info)=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('crash',()=>errors.push('Browser page crashed'));
 let boundsWorkers=0;page.on('worker',worker=>{if(worker.url().includes('DrawingSnapBoundsWorker'))boundsWorkers++;});
 await page.route('**/qa-grip/**',route=>route.fulfill({body:nativePacket(route.request().url().endsWith('/root'))}));
 await page.goto('/login');
 await page.evaluate(async()=>{
  const capture=modules=>{const original=modules[1].Editor.prototype.addObject;modules[1].Editor.prototype.addObject=function(...args){window.qaLargeEngine=this;return original.apply(this,args);};};
  if(window.__cadNativeRuntime)capture(await window.__cadNativeRuntime);else window.addEventListener('cad-native-runtime-ready',()=>window.__cadNativeRuntime.then(capture));
  const {createThreeEditor}=await import('/src/lib/threeEditor.ts');const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:1000';document.body.append(host);
  window.qaLargeHandle=await createThreeEditor(host,{onSnapshot:snapshot=>window.qaLargeState=snapshot});
  await window.qaLargeHandle.loadDrawing(await(await fetch('/qa-grip/root')).arrayBuffer(),'large-grip.dwg',async(name,signal)=>(await fetch('/qa-grip/'+name,{signal})).arrayBuffer());
 });
 await expect.poll(()=>page.evaluate(()=>window.qaLargeState.layers[0]?.children?.length||0)).toBe(1);
 const center=await page.locator('.oda-osnap-marker').evaluate(element=>{const r=element.parentElement.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};});
 await page.mouse.click(center.x,center.y);
 await expect(page.locator('.oda-move-source-grip[data-snap-type="endpoint"]')).toHaveCount(2);
 await expect(page.locator('.oda-move-source-grip[data-snap-type="midpoint"]')).toHaveCount(1);
 const grip=await page.locator('.oda-move-source-grip[data-snap-type="midpoint"]').boundingBox();
 await page.mouse.click(grip!.x+grip!.width/2,grip!.y+grip!.height/2);
 const before=await page.evaluate(()=>({position:window.qaLargeEngine.selected.position.toArray(),promoted:!window.qaLargeEngine.selected.userData.cadDisplayOnly,suppressed:window.qaLargeEngine.scene.userData.cadLargeSuppressedKeys.length}));
 expect(before.promoted).toBe(true);expect(before.suppressed).toBe(1);
 for(let i=0;i<4;i++){await page.mouse.move(center.x+30+i*10,center.y+20,{steps:3});await page.mouse.wheel(0,i%2?-120:120);}
 await page.mouse.move(center.x+90,center.y+40,{steps:6});await page.mouse.click(center.x+90,center.y+40);
 const after=await page.evaluate(()=>window.qaLargeEngine.selected.position.toArray());expect(after).not.toEqual(before.position);
 await page.screenshot({path:info.outputPath('streamed-snap-move.png')});
 await page.evaluate(()=>window.qaLargeHandle.undo());
 await expect.poll(()=>page.evaluate(()=>window.qaLargeEngine.selected.position.toArray())).toEqual(before.position);
 await expect.poll(()=>boundsWorkers).toBeGreaterThan(0);expect(errors).toEqual([]);
});
