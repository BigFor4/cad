import {test, expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('FE snaps are immediately available for move, scale and rotate without prepared data', async ({page}) => {
  const manifest=JSON.parse(await readFile('tests/fixtures/ecs-text.json','utf8'));
  delete manifest.snapData;
  const json=Buffer.from(JSON.stringify(manifest)), header=Buffer.alloc(12);
  header.write('CADVIEW1');header.writeUInt32LE(json.length,8);
  await page.route('**/qa-local-snap',route=>route.fulfill({body:Buffer.concat([header,json,Buffer.alloc(-json.length&3)])}));
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/login');
  await page.evaluate(async()=>{
    const capture=modules=>{const add=modules[1].Editor.prototype.addObject;modules[1].Editor.prototype.addObject=function(...args){window.qaSnapEngine=this;return add.apply(this,args);};};
    if(window.__cadNativeRuntime)capture(await window.__cadNativeRuntime);
    else window.addEventListener('cad-native-runtime-ready',()=>window.__cadNativeRuntime.then(capture));
    const {createThreeEditor}=await import('/src/lib/threeEditor.ts');
    const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:1000';document.body.append(host);
    window.qaSnapHandle=await createThreeEditor(host,{onSnapshot:snapshot=>{window.qaSnapSnapshot=snapshot;}});
    await window.qaSnapHandle.loadDrawing(await(await fetch('/qa-local-snap')).arrayBuffer(),'snap.dwg');
    const [THREE]=await window.__cadNativeRuntime, engine=window.qaSnapEngine;
    engine.scene.children.filter(o=>o.userData?.odaDrawing).forEach(o=>engine.removeObject(o));
    const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-100,0,0),new THREE.Vector3(100,0,0)]),new THREE.LineBasicMaterial());
    line.userData.odaEditorCreated=true;line.userData.editData={type:'line',points:[new THREE.Vector3(-100,0,0),new THREE.Vector3(100,0,0)]};
    engine.addObject(line);engine.select(line);engine.focusTop(line);engine.objectSnapMode=true;
    window.qaSnapLine=line;
    const target=line.clone();target.userData.editData={type:"line",points:line.userData.editData.points.map(p=>p.clone())};target.position.z=30;engine.addObject(target);window.qaSnapTarget=target;
  });
  for(const command of ['MOVE','SCALE','ROTATE']){
    await page.keyboard.press('Escape');
    const point=await page.evaluate(command=>{
      const engine=window.qaSnapEngine;engine.select(window.qaSnapLine);window.qaSnapHandle.command(command);
      const p=window.qaSnapLine.localToWorld(window.qaSnapLine.userData.editData.points[0].clone()).project(engine.viewportCamera);
      const rect=document.querySelector('.oda-osnap-marker').parentElement.getBoundingClientRect();
      return {x:rect.left+(p.x+1)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
    },command);
    await page.mouse.move(point.x+30,point.y+30);
    await page.mouse.move(point.x,point.y);
    await expect(page.locator('.oda-osnap-marker')).toBeVisible();
    await expect(page.locator('.oda-osnap-marker')).toHaveAttribute('data-snap-type','endpoint');
    await page.mouse.click(point.x,point.y);
    const target=await page.evaluate(()=>{
      const engine=window.qaSnapEngine, object=window.qaSnapTarget;
      const p=object.localToWorld(object.userData.editData.points[0].clone()).project(engine.viewportCamera);
      const rect=document.querySelector('.oda-osnap-marker').parentElement.getBoundingClientRect();
      return {x:rect.left+(p.x+1)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
    });
    await page.mouse.move(target.x,target.y);
    await expect(page.locator('.oda-osnap-marker')).toBeVisible();
    await expect(page.locator('.oda-osnap-marker')).toHaveAttribute('data-snap-type','endpoint');
  }
  await page.keyboard.press('Escape');
  const blockPoint=await page.evaluate(()=>{
    const engine=window.qaSnapEngine;
    for(const object of [window.qaSnapLine,window.qaSnapTarget]) {
      object.userData.cadInstancePath=['native-block-instance'];
      object.userData.cadSourceEntity={sourceId:'native-drawing'};
    }
    engine.signals.sceneGraphChanged.dispatch();engine.deselect();
    const p=window.qaSnapLine.localToWorld(window.qaSnapLine.userData.editData.points[0].clone()).project(engine.viewportCamera);
    const rect=document.querySelector('.oda-osnap-marker').parentElement.getBoundingClientRect();
    return {x:rect.left+(p.x+1)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
  });
  await page.mouse.click(blockPoint.x,blockPoint.y);
  await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(2);
  expect(await page.evaluate(()=>window.qaSnapHandle.action('EXPLODE'))).toBe(true);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.qaSnapEngine.deselect());
  expect(await page.evaluate(()=>window.qaSnapEngine.getCadBlockSelectionKey(window.qaSnapLine))).toBe(null);
  await page.mouse.click(blockPoint.x,blockPoint.y);
  await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(1);
  await page.evaluate(()=>window.qaSnapHandle.undo());
  await page.keyboard.press('Escape');await page.evaluate(()=>window.qaSnapEngine.deselect());await page.mouse.click(blockPoint.x,blockPoint.y);
  await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(2);
  await page.evaluate(()=>{
    const engine=window.qaSnapEngine, line=window.qaSnapLine;
    line.userData.cadInstancePath=[];line.userData.cadDisplayOnly=true;line.userData.locked=true;
    engine.signals.sceneGraphChanged.dispatch();engine.selectObjects([line]);
  });
  await expect(page.locator('.oda-move-source-grip[data-snap-type="endpoint"]')).toHaveCount(2);
  await expect(page.locator('.oda-move-source-grip[data-snap-type="midpoint"]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

