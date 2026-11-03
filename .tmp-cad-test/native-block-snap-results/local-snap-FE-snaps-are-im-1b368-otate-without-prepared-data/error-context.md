# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: local-snap.spec.ts >> FE snaps are immediately available for move, scale and rotate without prepared data
- Location: tests\e2e\local-snap.spec.ts:4:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator:  locator('.oda-osnap-marker')
Expected: visible
Received: hidden
Timeout:  30000ms

Call log:
  - Expect "toBeVisible" locator('.oda-osnap-marker') with timeout 30000ms
  - waiting for locator('.oda-osnap-marker')
    63 × locator resolved to <div title="Endpoint snap" class="oda-osnap-marker" data-snap-type="endpoint" aria-label="Endpoint snap" data-candidate-id="d4242d1a-5141-4bda-b22f-022a6abc6cf6@:endpoint:-100,0,0">…</div>
       - unexpected value "hidden"

```

```yaml
- banner:
  - button "△ CADNATIVE"
  - combobox "Ngôn ngữ":
    - option "Tiếng Việt" [selected]
    - option "English"
    - option "Français"
    - option "Deutsch"
    - option "हिन्दी (भारत)"
    - option "English (Australia)"
    - option "한국어"
    - option "日本語"
    - option "中文"
- main:
  - text: KHÔNG GIAN CAD CỦA BẠN
  - heading "Đăng nhập" [level=1]
  - text: Email
  - textbox "Email"
  - text: Mật khẩu
  - textbox "Mật khẩu"
  - button "Hiện mật khẩu"
  - checkbox "Ghi nhớ đăng nhập"
  - text: Ghi nhớ đăng nhập
  - button "Đăng nhập"
  - button "Tạo tài khoản"
  - button "Quên mật khẩu"
- text: 6 Objects 16 Vertices 6 Triangles 0.60 Render time
- img
- img "Move from Endpoint":
  - img
- img "Move from Midpoint":
  - img
- text: Base
- img
```

# Test source

```ts
  1  | import {test, expect} from '@playwright/test';
  2  | import {readFile} from 'node:fs/promises';
  3  | 
  4  | test('FE snaps are immediately available for move, scale and rotate without prepared data', async ({page}) => {
  5  |   const manifest=JSON.parse(await readFile('tests/fixtures/ecs-text.json','utf8'));
  6  |   delete manifest.snapData;
  7  |   const json=Buffer.from(JSON.stringify(manifest)), header=Buffer.alloc(12);
  8  |   header.write('CADVIEW1');header.writeUInt32LE(json.length,8);
  9  |   await page.route('**/qa-local-snap',route=>route.fulfill({body:Buffer.concat([header,json,Buffer.alloc(-json.length&3)])}));
  10 |   const errors:string[]=[];
  11 |   page.on('pageerror',error=>errors.push(error.message));
  12 |   await page.goto('/login');
  13 |   await page.evaluate(async()=>{
  14 |     const capture=modules=>{const add=modules[1].Editor.prototype.addObject;modules[1].Editor.prototype.addObject=function(...args){window.qaSnapEngine=this;return add.apply(this,args);};};
  15 |     if(window.__cadNativeRuntime)capture(await window.__cadNativeRuntime);
  16 |     else window.addEventListener('cad-native-runtime-ready',()=>window.__cadNativeRuntime.then(capture));
  17 |     const {createThreeEditor}=await import('/src/lib/threeEditor.ts');
  18 |     const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:1000';document.body.append(host);
  19 |     window.qaSnapHandle=await createThreeEditor(host,{onSnapshot:snapshot=>{window.qaSnapSnapshot=snapshot;}});
  20 |     await window.qaSnapHandle.loadDrawing(await(await fetch('/qa-local-snap')).arrayBuffer(),'snap.dwg');
  21 |     const [THREE]=await window.__cadNativeRuntime, engine=window.qaSnapEngine;
  22 |     engine.scene.children.filter(o=>o.userData?.odaDrawing).forEach(o=>engine.removeObject(o));
  23 |     const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-100,0,0),new THREE.Vector3(100,0,0)]),new THREE.LineBasicMaterial());
  24 |     line.userData.odaEditorCreated=true;line.userData.editData={type:'line',points:[new THREE.Vector3(-100,0,0),new THREE.Vector3(100,0,0)]};
  25 |     engine.addObject(line);engine.select(line);engine.focusTop(line);engine.objectSnapMode=true;
  26 |     window.qaSnapLine=line;
  27 |     const target=line.clone();target.userData.editData={type:"line",points:line.userData.editData.points.map(p=>p.clone())};target.position.z=30;engine.addObject(target);window.qaSnapTarget=target;
  28 |   });
  29 |   for(const command of ['MOVE','SCALE','ROTATE']){
  30 |     await page.keyboard.press('Escape');
  31 |     const point=await page.evaluate(command=>{
  32 |       const engine=window.qaSnapEngine;engine.select(window.qaSnapLine);window.qaSnapHandle.command(command);
  33 |       const p=window.qaSnapLine.localToWorld(window.qaSnapLine.userData.editData.points[0].clone()).project(engine.viewportCamera);
  34 |       const rect=document.querySelector('.oda-osnap-marker').parentElement.getBoundingClientRect();
  35 |       return {x:rect.left+(p.x+1)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
  36 |     },command);
  37 |     await page.mouse.move(point.x+30,point.y+30);
  38 |     await page.mouse.move(point.x,point.y);
  39 |     await expect(page.locator('.oda-osnap-marker')).toBeVisible();
  40 |     await expect(page.locator('.oda-osnap-marker')).toHaveAttribute('data-snap-type','endpoint');
  41 |     await page.mouse.click(point.x,point.y);
  42 |     const target=await page.evaluate(()=>{
  43 |       const engine=window.qaSnapEngine, object=window.qaSnapTarget;
  44 |       const p=object.localToWorld(object.userData.editData.points[0].clone()).project(engine.viewportCamera);
  45 |       const rect=document.querySelector('.oda-osnap-marker').parentElement.getBoundingClientRect();
  46 |       return {x:rect.left+(p.x+1)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
  47 |     });
  48 |     await page.mouse.move(target.x,target.y);
> 49 |     await expect(page.locator('.oda-osnap-marker')).toBeVisible();
     |                                                     ^ Error: expect(locator).toBeVisible() failed
  50 |     await expect(page.locator('.oda-osnap-marker')).toHaveAttribute('data-snap-type','endpoint');
  51 |   }
  52 |   await page.keyboard.press('Escape');
  53 |   const blockPoint=await page.evaluate(()=>{
  54 |     const engine=window.qaSnapEngine;
  55 |     for(const object of [window.qaSnapLine,window.qaSnapTarget]) {
  56 |       object.userData.cadInstancePath=['native-block-instance'];
  57 |       object.userData.cadSourceEntity={sourceId:'native-drawing'};
  58 |     }
  59 |     engine.signals.sceneGraphChanged.dispatch();engine.deselect();
  60 |     const p=window.qaSnapLine.localToWorld(window.qaSnapLine.userData.editData.points[0].clone()).project(engine.viewportCamera);
  61 |     const rect=document.querySelector('.oda-osnap-marker').parentElement.getBoundingClientRect();
  62 |     return {x:rect.left+(p.x+1)*rect.width/2,y:rect.top+(1-p.y)*rect.height/2};
  63 |   });
  64 |   await page.mouse.click(blockPoint.x,blockPoint.y);
  65 |   await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(2);
  66 |   expect(await page.evaluate(()=>window.qaSnapHandle.action('EXPLODE'))).toBe(true);
  67 |   await page.keyboard.press('Escape');
  68 |   await page.evaluate(()=>window.qaSnapEngine.deselect());
  69 |   expect(await page.evaluate(()=>window.qaSnapEngine.getCadBlockSelectionKey(window.qaSnapLine))).toBe(null);
  70 |   await page.mouse.click(blockPoint.x,blockPoint.y);
  71 |   await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(1);
  72 |   await page.evaluate(()=>window.qaSnapHandle.undo());
  73 |   await page.keyboard.press('Escape');await page.evaluate(()=>window.qaSnapEngine.deselect());await page.mouse.click(blockPoint.x,blockPoint.y);
  74 |   await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(2);
  75 |   await page.evaluate(()=>{
  76 |     const engine=window.qaSnapEngine, line=window.qaSnapLine;
  77 |     line.userData.cadInstancePath=[];line.userData.cadDisplayOnly=true;line.userData.locked=true;
  78 |     engine.signals.sceneGraphChanged.dispatch();engine.select(line);
  79 |   });
  80 |   await expect(page.locator('.oda-move-source-grip[data-snap-type="endpoint"]')).toHaveCount(2);
  81 |   await expect(page.locator('.oda-move-source-grip[data-snap-type="midpoint"]')).toHaveCount(1);
  82 |   expect(errors).toEqual([]);
  83 | });
  84 | 
  85 | 
```