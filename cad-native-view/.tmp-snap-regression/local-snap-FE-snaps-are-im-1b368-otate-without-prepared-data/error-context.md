# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: local-snap.spec.ts >> FE snaps are immediately available for move, scale and rotate without prepared data
- Location: tests\e2e\local-snap.spec.ts:4:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 1
Received: 2

Call Log:
- Timeout 30000ms exceeded while waiting on the predicate
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e3]:
    - banner [ref=e4]:
      - button "△ CADNATIVE" [ref=e5] [cursor=pointer]
      - combobox "Ngôn ngữ" [ref=e7] [cursor=pointer]:
        - option "Tiếng Việt" [selected]
        - option "English"
        - option "Français"
        - option "Deutsch"
        - option "हिन्दी (भारत)"
        - option "English (Australia)"
        - option "한국어"
        - option "日本語"
        - option "中文"
    - main [ref=e8]:
      - text: KHÔNG GIAN CAD CỦA BẠN
      - heading "Đăng nhập" [level=1] [ref=e9]
      - generic [ref=e10]:
        - generic [ref=e11]:
          - text: Email
          - textbox "Email" [ref=e12]
        - generic [ref=e13]:
          - generic [ref=e14]: Mật khẩu
          - generic [ref=e15]:
            - textbox "Mật khẩu" [ref=e16]
            - button "Hiện mật khẩu" [ref=e17] [cursor=pointer]
        - generic [ref=e20]:
          - checkbox "Ghi nhớ đăng nhập" [ref=e21]
          - text: Ghi nhớ đăng nhập
        - button "Đăng nhập" [ref=e22] [cursor=pointer]
        - generic [ref=e23]:
          - button "Tạo tài khoản" [ref=e24] [cursor=pointer]
          - button "Quên mật khẩu" [ref=e25] [cursor=pointer]
  - generic [ref=e27]:
    - generic:
      - generic: "6"
      - generic: Objects
      - generic: "16"
      - generic: Vertices
      - generic: "6"
      - generic: Triangles
      - generic: "0.80"
      - generic: Render time
    - generic "Selection center"
    - generic:
      - img "Move from Endpoint"
      - img "Move from Endpoint"
      - img "Move from Midpoint"
      - img "Move from Endpoint"
      - img "Move from Endpoint"
      - img "Move from Midpoint"
    - generic "Transform base point": Base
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
  49 |     await expect(page.locator('.oda-osnap-marker')).toBeVisible();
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
  68 |   await page.mouse.click(blockPoint.x,blockPoint.y);
> 69 |   await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(1);
     |                                                                                    ^ Error: expect(received).toBe(expected) // Object.is equality
  70 |   await page.evaluate(()=>window.qaSnapHandle.undo());
  71 |   await page.keyboard.press('Escape');await page.mouse.click(blockPoint.x,blockPoint.y);
  72 |   await expect.poll(()=>page.evaluate(()=>window.qaSnapSnapshot.selection.length)).toBe(2);
  73 |   expect(errors).toEqual([]);
  74 | });
  75 | 
  76 | 
```