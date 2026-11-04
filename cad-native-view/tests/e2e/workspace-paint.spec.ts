import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

test.use({ trace: 'off', screenshot: 'off' });
let savedState: Record<string, unknown> | null = null;
let revision = 0;
async function openTextFixture(page: Page, packet: Buffer) {
  page.on('pageerror', (error) => console.error('Viewer runtime:', error.stack));
  const id = '11111111111111111111111111111111',
    job = '22222222222222222222222222222222';
  const source = {
    sourceVersionId: id,
    formatForm: 'DWG',
    sha256: '0e66cbf4795b2c76e4448c47baf4896242fa88ededd351bef2b7e1f532cbf70c',
  };
  await page.addInitScript(() => {
    localStorage.setItem('cad-native-view.locale', 'en');
    window.addEventListener('cad-native-runtime-ready', () => {
      window.__cadNativeRuntime.then((modules) => {
        const previous = modules[1].Editor.prototype.addObject;
        modules[1].Editor.prototype.addObject = function (...args) {
          window.qaRuntime = this;
          return previous.apply(this, args);
        };
      });
    });
  });
  await page.route('**/cad-api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/cad-api', '');
    let data;
    if (path === '/auth/me')
      data = { id: 'qa', name: 'Text QA', email: 'qa@example.com', verified: true };
    else if (path === '/healthz') data = { status: 'ok' };
    else if (path.endsWith('/workspace')) {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON();
        expect(body.revision).toBe(revision);
        savedState = body.state;
        revision++;
      }
      data = {
        revision,
        baseRevision: job + ':0',
        url: savedState ? 'http://127.0.0.1:5174/qa/workspace' : null,
      };
    } else if (path === '/v1/drawings')
      data = {
        items: [
          {
            id,
            filename: 'ecs-text-fixture.dwg',
            status: 'ready',
            bytes: 1000,
            formatForm: 'DWG',
            sourceVersionId: id,
            currentJobId: job,
            createdAt: '2026-10-26T00:00:00Z',
            updatedAt: '2026-10-27T01:00:00Z',
          },
        ],
        total: 1,
        pageSize: 20,
      };
    else if (path === `/v1/drawings/${id}`)
      data = {
        id,
        filename: 'ecs-text-fixture.dwg',
        currentJobId: job,
        status: 'ready',
        sourceVersionId: id,
      };
    else if (path === `/v1/documents/${id}`) data = source;
    else if (path.endsWith('/artifacts/report.json'))
      data = { url: 'http://127.0.0.1:5174/qa/report' };
    else if (path.endsWith('/artifacts/view.cadview'))
      data = { url: 'http://127.0.0.1:5174/qa/view' };
    else if (path === `/v1/jobs/${job}`)
      data = {
        id: job,
        status: 'succeeded',
        generation: 0,
        revision: 1,
        artifacts: [{ name: 'view.cadview' }, { name: 'report.json' }],
      };
    else data = { items: [], total: 0 };
    await route.fulfill({ json: data });
  });
  await page.routeWebSocket('**/v1/events', (socket) =>
    socket.send(JSON.stringify({ type: 'ready' })),
  );
  await page.route('**/qa/view', (route) =>
    route.fulfill({ body: packet, contentType: 'application/octet-stream' }),
  );
  await page.route('**/qa/report', (route) =>
    route.fulfill({
      json: {
        metrics: {
          units: { unit: 'drawing-unit' },
          layers: [],
          unsupportedTypes: {},
          complete: false,
        },
        issues: [],
        export: {},
        complete: false,
      },
    }),
  );
  await page.route('**/qa/workspace', (route) => route.fulfill({ json: savedState }));
  await page.goto('/viewer/' + id, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.document-tab')).toContainText('ecs-text-fixture.dwg');
}

test('paint closed regions and edges, keyboard undo/redo, save and reload, compact workspace', async ({
  page,
}, info) => {
  savedState = null;
  revision = 0;
  const output = info.outputPath('paint.cadview');
  execFileSync(
    process.env.CAD_TEST_PYTHON || 'python',
    [
      '-X',
      'utf8',
      '-c',
      'import json,sys;from cad_native.view import write_view;write_view(json.load(open(sys.argv[1])),sys.argv[2],compressed=True)',
      resolve('../cad-native-converter/tests/fixtures/paint-workspace.json'),
      output,
    ],
    { cwd: resolve('../cad-native-converter') },
  );
  await openTextFixture(page, await readFile(output));
  await expect
    .poll(() =>
      page.evaluate(() => document.querySelector('#viewport').getBoundingClientRect().height),
    )
    .toBeGreaterThan(800);
  const pixels = await page.evaluate(async () => {
    const T = (await window.__cadNativeRuntime)[0],
      box = new T.Box3(),
      points = [];
    window.qaRuntime.scene.traverse((o) => {
      if (/^S[0-3]$/.test(o.userData.handle || '')) {
        o.updateWorldMatrix(true, false);
        box.union(new T.Box3().setFromObject(o));
        if (o.userData.handle === 'S0') window.qaEdge = o;
      }
    });
    const rect = document.querySelector('#viewport').getBoundingClientRect(),
      pixel = (p) => {
        p.project(window.qaRuntime.camera);
        return {
          x: rect.x + ((p.x + 1) * rect.width) / 2,
          y: rect.y + ((1 - p.y) * rect.height) / 2,
        };
      };
    return {
      center: pixel(box.getCenter(new T.Vector3())),
      edge: pixel(new T.Box3().setFromObject(window.qaEdge).getCenter(new T.Vector3())),
    };
  });
  const fills = () =>
    page.evaluate(() => {
      let n = 0;
      window.qaRuntime.scene.traverse((o) => {
        if (o.userData.drawType === 'fill') n++;
      });
      return n;
    });
  await page.getByRole('button',{name:'Drawing color',exact:true}).click();
  await page.getByLabel('Drawing color hex',{exact:true}).fill('#3366ff');
  await page.getByLabel('Drawing color alpha',{exact:true}).fill('42');
  await page.getByRole('button',{name:'Apply color',exact:true}).click();
  await page.getByRole('button', { name: 'Paint / solid fill', exact: true }).click();
  await page.mouse.move(pixels.center.x, pixels.center.y);
  await expect(page.locator('.cad-paint-cursor')).toBeVisible();
  await page.mouse.click(pixels.center.x, pixels.center.y);
  await expect.poll(fills).toBe(1);
  expect(await page.evaluate(()=>{let alpha;window.qaRuntime.scene.traverse(o=>{if(o.userData.drawType==='fill')alpha=o.material.opacity});return alpha})).toBeCloseTo(.42,2);
  await page.getByLabel('CAD command', { exact: true }).focus();
  await page.keyboard.press('Control+z');
  await expect.poll(fills).toBe(0);
  await page.keyboard.press('Control+y');
  await expect.poll(fills).toBe(1);
  await page.mouse.click(pixels.edge.x, pixels.edge.y);
  const color = () => page.evaluate(() => window.qaEdge.material.color.getHex());
  await expect.poll(color).toBe(0x3366ff);
  await page.getByLabel('CAD command', { exact: true }).focus();
  await page.keyboard.press('Control+z');
  await expect.poll(color).toBe(0xffffff);
  expect(await fills()).toBe(1);
  await page.keyboard.press('Control+y');
  await expect.poll(color).toBe(0x3366ff);
  await page.keyboard.press('Control+s');
  await expect.poll(() => revision).toBe(1);
  expect(savedState?.schemaVersion).toBe('cad-workspace-v1');
  await expect(page.locator('.command-message')).toContainText('Saved to cloud');
  await page.reload();
  await expect(page.locator('.document-tab')).toContainText('ecs-text-fixture.dwg');
  await expect.poll(fills).toBe(1);
  await expect
    .poll(() =>
      page.evaluate(() => {
        let color;
        window.qaRuntime.scene.traverse((o) => {
          if (o.userData.handle === 'S0') color = o.material.color.getHex();
        });
        return color;
      }),
    )
    .toBe(0x3366ff);
  await page.mouse.move(900, 44);
  await page.screenshot({ path: info.outputPath('compact-paint-saved.png') });
  expect(
    await page.getByRole('link', { name: 'CAD Native', exact: true }).getAttribute('href'),
  ).toBe('/files');
  await page.getByRole('link', { name: 'CAD Native', exact: true }).click();
  await expect(page).toHaveURL(/\/files$/);
  await expect(page.getByRole('columnheader', { name: 'Updated', exact: true })).toBeVisible();
  const filename = page.getByRole('button', { name: 'ecs-text-fixture.dwg', exact: true });
  await filename.hover();
  await expect
    .poll(() => filename.evaluate((el) => getComputedStyle(el).backgroundColor))
    .not.toBe('rgba(0, 0, 0, 0)');
  await filename.click();
  await expect(page).toHaveURL(/\/viewer\/[a-f0-9]{32}$/);
  await expect(page.locator('.document-tab')).toContainText('ecs-text-fixture.dwg');
  await expect.poll(fills).toBe(1);
  const edgePoint=await page.evaluate(async()=>{const T=(await window.__cadNativeRuntime)[0];let edge;window.qaRuntime.scene.traverse(o=>{if(o.userData.handle==='S0')edge=o});window.qaEdge=edge;const p=new T.Box3().setFromObject(edge).getCenter(new T.Vector3()).project(window.qaRuntime.camera),r=document.querySelector('#viewport').getBoundingClientRect();return{x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2}});
  await page.mouse.click(edgePoint.x,edgePoint.y);
  await page.getByRole('button',{name:'Properties panel',exact:true}).click();
  await page.getByRole('button',{name:'Color',exact:true}).click();
  await page.getByLabel('Color hex',{exact:true}).fill('#ed4d88');await page.getByLabel('Color alpha',{exact:true}).fill('25');await page.getByRole('button',{name:'Apply color',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.qaEdge.material.color.getHex())).toBe(0xed4d88);
  expect(await page.evaluate(()=>window.qaEdge.material.opacity)).toBeCloseTo(.25,2);
  await page.getByLabel('CAD command',{exact:true}).focus();await page.keyboard.press('Control+z');await expect.poll(()=>page.evaluate(()=>window.qaEdge.material.color.getHex())).toBe(0x3366ff);
  await page.keyboard.press('Control+y');await page.keyboard.press('Control+s');await expect.poll(()=>revision).toBe(2);
  await page.reload();await expect.poll(()=>page.evaluate(()=>{let alpha;window.qaRuntime?.scene.traverse(o=>{if(o.userData.handle==='S0')alpha=o.material.opacity});return alpha})).toBeCloseTo(.25,2);
});

test('inline font and color edits are committed by cloud Save and survive two reloads', async ({page},info)=>{
 savedState=null;revision=0;
 const output=info.outputPath('text-save.cadview');execFileSync(process.env.CAD_TEST_PYTHON||'python',['-X','utf8','-c','import json,sys;from cad_native.view import write_view;write_view(json.load(open(sys.argv[1])),sys.argv[2],compressed=True)',resolve('../cad-native-converter/tests/fixtures/paint-workspace.json'),output],{cwd:resolve('../cad-native-converter')});
 await openTextFixture(page,await readFile(output));
 await page.getByRole('button',{name:'Draw',exact:true}).click();await page.getByRole('menuitem',{name:'Text',exact:true}).click();
 await page.mouse.move(350,400);await page.mouse.down();await page.mouse.move(900,580,{steps:8});await page.mouse.up();
 const text=page.locator('.oda-rich-text-content');await expect(text).toBeVisible();await text.focus();await page.keyboard.insertText('Aa Việt 123');await text.press('Control+a');
 await page.getByLabel('Selected text size',{exact:true}).fill('80');
 await page.getByLabel('Selected text font',{exact:true}).selectOption('Dancing Script',{force:true});
 await page.getByLabel('Selected text color',{exact:true}).fill('#f57c00');
 await page.locator('.app-header').getByRole('button',{name:'Save',exact:true}).click();
 await expect.poll(()=>revision).toBe(1);await expect(text).toHaveCount(0);await page.reload();await expect(page.locator('.document-tab')).toContainText('ecs-text-fixture.dwg');
 const inspect=()=>page.evaluate(()=>{if(!window.qaRuntime)return null;let found;window.qaRuntime.scene.traverse(o=>{if(o.userData.odaEditorCreated&&o.userData.drawType==='text'&&o.userData.text?.startsWith('Aa Việt'))found=o});return found?{text:found.userData.text,font:found.userData.richText.paragraphs[0].runs[0].fontFamily,color:found.userData.richText.paragraphs[0].runs[0].color,children:found.children.length}:null});
 await expect.poll(inspect).toMatchObject({text:'Aa Việt 123',font:'Dancing Script',color:'#f57c00'});
 expect((await inspect())?.children).toBeGreaterThan(0);
 const point=await page.evaluate(async()=>{const T=(await window.__cadNativeRuntime)[0];let root,glyph;window.qaRuntime.scene.traverse(o=>{if(o.userData.odaEditorCreated&&o.userData.text==='Aa Việt 123')root=o});root.traverse(o=>{if(!glyph&&o.isMesh&&!o.userData.textBoxFrame&&o.geometry?.attributes.position?.count>=3)glyph=o});const a=glyph.geometry.attributes.position,index=glyph.geometry.index,p=new T.Vector3();for(let i=0;i<3;i++)p.add(new T.Vector3().fromBufferAttribute(a,index?index.getX(i):i));p.divideScalar(3);glyph.localToWorld(p);p.project(window.qaRuntime.camera);const r=document.querySelector('#viewport').getBoundingClientRect();return{x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2}});
 await page.mouse.dblclick(point.x,point.y);await expect(text).toBeVisible();await text.focus();await text.press('Control+a');await page.keyboard.insertText('Aa Việt đã sửa');
 await page.locator('.app-header').getByRole('button',{name:'Save',exact:true}).click();await expect.poll(()=>revision).toBe(2);await page.reload();await expect.poll(inspect).toMatchObject({text:'Aa Việt đã sửa',font:'Dancing Script',color:'#f57c00'});
 await page.screenshot({path:info.outputPath('inline-text-saved-reloaded.png')});
});

test('bucket previews and fills only the connected sector of an actual ECS circle',async({page},info)=>{
 savedState=null;revision=0;
 const output=info.outputPath('ecs-circle.cadview');execFileSync(process.env.CAD_TEST_PYTHON||'python',['-X','utf8','-c','import json,sys;from cad_native.view import write_view;write_view(json.load(open(sys.argv[1])),sys.argv[2],compressed=True)',resolve('../cad-native-converter/tests/fixtures/ecs-fill-circle.json'),output],{cwd:resolve('../cad-native-converter')});
 await openTextFixture(page,await readFile(output));
 const circle=await page.evaluate(async()=>{const T=(await window.__cadNativeRuntime)[0];let ring;window.qaRuntime.scene.traverse(o=>{if(o.userData.entityType==='CIRCLE'&&o.geometry)ring=o});const box=new T.Box3().setFromObject(ring),c=box.getCenter(new T.Vector3()),r=(box.max.x-box.min.x)/2,p=c.clone().add(new T.Vector3(r*.5,0,r*.2));p.project(window.qaRuntime.camera);const rect=document.querySelector('#viewport').getBoundingClientRect();return{x:rect.x+(p.x+1)*rect.width/2,y:rect.y+(1-p.y)*rect.height/2,r};});
 await page.getByRole('button',{name:'Drawing color',exact:true}).click();await page.getByLabel('Drawing color hex',{exact:true}).fill('#36c9b4');await page.getByLabel('Drawing color alpha',{exact:true}).fill('60');await page.getByRole('button',{name:'Apply color',exact:true}).click();
 await page.getByRole('button',{name:'Paint / solid fill',exact:true}).click();
 const before=await page.evaluate(()=>window.qaRuntime.history.undos.length);
 await page.mouse.move(circle.x,circle.y);await expect.poll(()=>page.evaluate(()=>{let n=0;window.qaRuntime.scene.traverse(o=>{if(o.userData.cadPaintPreview)n++});return n})).toBe(1);
 expect(await page.evaluate(()=>window.qaRuntime.history.undos.length)).toBe(before);
 await page.screenshot({path:info.outputPath('ecs-circle-fill-preview.png')});await page.mouse.click(circle.x,circle.y);
 const fill=()=>page.evaluate(()=>{let result;window.qaRuntime.scene.traverse(o=>{if(o.userData.drawType==='fill'){const p=o.geometry.attributes.position;let area=0;for(let i=0;i<p.count;i+=3)area+=Math.abs((p.getX(i+1)-p.getX(i))*(p.getZ(i+2)-p.getZ(i))-(p.getZ(i+1)-p.getZ(i))*(p.getX(i+2)-p.getX(i)))/2;result={area,alpha:o.material.opacity,color:o.material.color.getHex()}}});return result});
 await expect.poll(fill).not.toBeUndefined();const result=await fill();expect(result.area).toBeGreaterThan(0);expect(result.area).toBeLessThan(Math.PI*circle.r*circle.r*.6);expect(result.alpha).toBeCloseTo(.6,2);expect(result.color).toBe(0x36c9b4);
 await page.mouse.move(1400,40);await page.screenshot({path:info.outputPath('ecs-circle-sector-filled.png')});
});

test('fill follows the latest hover, stays inside a small frame and centers its icon',async({page},info)=>{
 savedState=null;revision=0;
 // Delay worker replies so moving while another region is in flight is covered.
 await page.addInitScript(()=>{const NativeWorker=window.Worker;window.Worker=class extends NativeWorker{
  set onmessage(callback){super.onmessage=event=>setTimeout(()=>callback?.call(this,event),600);}
  get onmessage(){return super.onmessage;}
 };});
 const output=info.outputPath('adjacent-frames.cadview');
 execFileSync(process.env.CAD_TEST_PYTHON||'python',['-X','utf8','-c',
  'import json,sys;from cad_native.view import write_view;s=json.load(open(sys.argv[1]));template=next(e for e in s["entities"] if e.get("handle")=="S0");paths=[[[0,0],[100,0],[100,100],[0,100],[0,0]],[[20,20],[40,20],[40,40],[20,40],[20,20]],[[20,20],[10,20],[10,30],[20,30],[20,20]],[[24,24],[28,24],[28,28],[24,28],[24,24]]];s["entities"]=[dict(template,id=f"F{i}-{j}",handle=f"F{i}-{j}",geometry={"kind":"LINE","start":[*a,0],"end":[*b,0]}) for i,path in enumerate(paths) for j,(a,b) in enumerate(zip(path,path[1:]))];write_view(s,sys.argv[2],compressed=True)',
  resolve('../cad-native-converter/tests/fixtures/paint-workspace.json'),output],{cwd:resolve('../cad-native-converter')});
 await openTextFixture(page,await readFile(output));
 const pixels=await page.evaluate(async()=>{
  const T=(await window.__cadNativeRuntime)[0];let edge;
  window.qaRuntime.scene.traverse(o=>{if(o.userData.handle==='F1-0')edge=o});
  const r=document.querySelector('#viewport').getBoundingClientRect();
  // Source geometry may be centered by the adapter. Derive from its world bounds.
  const a=edge.geometry.attributes.position;
  const p=new T.Vector3().fromBufferAttribute(a,0);edge.localToWorld(p);
  const dx=new T.Vector3().setFromMatrixColumn(edge.matrixWorld,0),dy=new T.Vector3().setFromMatrixColumn(edge.matrixWorld,1);
  const at=(x,y)=>{const v=p.clone().addScaledVector(dx,x-20).addScaledVector(dy,y-20).project(window.qaRuntime.camera);return{x:r.x+(v.x+1)*r.width/2,y:r.y+(1-v.y)*r.height/2}};
  return {outside:at(70,70),small:at(34,34)};
 });
 await page.getByRole('button',{name:'Drawing color',exact:true}).click();
 await page.getByLabel('Drawing color hex',{exact:true}).fill('#ff3333');
 await page.getByRole('button',{name:'Apply color',exact:true}).click();
 await page.getByRole('button',{name:'Paint / solid fill',exact:true}).click();
 const previewBounds=()=>page.evaluate(async()=>{const T=(await window.__cadNativeRuntime)[0];let result;window.qaRuntime.scene.traverse(o=>{if(o.userData.cadPaintPreview){const box=new T.Box3().setFromObject(o);result={width:box.max.x-box.min.x,height:box.max.z-box.min.z}}});return result});
 await page.mouse.move(pixels.outside.x,pixels.outside.y);
 await page.waitForTimeout(300);
 await page.mouse.move(pixels.small.x,pixels.small.y);
 await expect.poll(previewBounds).toMatchObject({width:20,height:20});
 const icon=await page.locator('.cad-paint-cursor i').boundingBox();
 expect(icon.x+icon.width/2).toBeCloseTo(pixels.small.x,0);
 expect(icon.y+icon.height/2).toBeCloseTo(pixels.small.y,0);
 await page.screenshot({path:info.outputPath('small-frame-preview-centered.png')});
 await page.mouse.click(pixels.small.x,pixels.small.y);
 await expect.poll(()=>page.evaluate(()=>{let result;window.qaRuntime.scene.traverse(o=>{if(o.userData.drawType==='fill'){const p=o.geometry.attributes.position;let area=0;for(let i=0;i<p.count;i+=3)area+=Math.abs((p.getX(i+1)-p.getX(i))*(p.getZ(i+2)-p.getZ(i))-(p.getZ(i+1)-p.getZ(i))*(p.getX(i+2)-p.getX(i)))/2;result=area}});return result})).toBeCloseTo(384,2);
 await page.mouse.move(900,44);await page.screenshot({path:info.outputPath('small-frame-filled.png')});
});

test('actual native TEXT accepts mixed fonts and color and saves its MTEXT replacement',async({page},info)=>{
 savedState=null;revision=0;
 const output=info.outputPath('native-text.cadview');execFileSync(process.env.CAD_TEST_PYTHON||'python',['-X','utf8','-c','import json,sys;from cad_native.view import write_view;write_view(json.load(open(sys.argv[1])),sys.argv[2],compressed=True)',resolve('../cad-native-converter/tests/fixtures/ecs-native-text.json'),output],{cwd:resolve('../cad-native-converter')});
 await openTextFixture(page,await readFile(output));
 const point=await page.evaluate(async()=>{const T=(await window.__cadNativeRuntime)[0];let glyph;window.qaRuntime.scene.traverse(o=>{if(!glyph&&o.userData.cadTextVector&&o.geometry?.attributes.position?.count>=3)glyph=o});const a=glyph.geometry.attributes.position,index=glyph.geometry.index,p=new T.Vector3();for(let i=0;i<3;i++)p.add(new T.Vector3().fromBufferAttribute(a,index?index.getX(i):i));p.divideScalar(3);glyph.localToWorld(p);p.project(window.qaRuntime.camera);const r=document.querySelector('#viewport').getBoundingClientRect();return{x:r.x+(p.x+1)*r.width/2,y:r.y+(1-p.y)*r.height/2}});
 await page.mouse.dblclick(point.x,point.y);const text=page.locator('.oda-rich-text-content');await expect(text).toBeVisible();const original=await text.innerText();await text.focus();await text.press('Control+Home');for(let i=0;i<5;i++)await page.keyboard.press('Shift+ArrowRight');
 await page.getByLabel('Selected text font',{exact:true}).selectOption('Dancing Script',{force:true});await page.getByLabel('Selected text color',{exact:true}).fill('#ff8a32');
 await page.locator('.app-header').getByRole('button',{name:'Save',exact:true}).click();await expect.poll(()=>revision).toBe(1);await expect(text).toHaveCount(0);await page.reload();
 await expect.poll(()=>page.evaluate(()=>{let result;window.qaRuntime?.scene.traverse(o=>{if(o.userData.nativeTextPromotedToMText)result={text:o.userData.text,type:o.userData.entityType,fonts:[...new Set(o.userData.richText.paragraphs.flatMap(p=>p.runs.map(r=>r.fontFamily)))],colors:o.userData.richText.paragraphs.flatMap(p=>p.runs.map(r=>r.color))}});return result})).toMatchObject({text:original,type:'MTEXT',fonts:expect.arrayContaining(['Dancing Script']),colors:expect.arrayContaining(['#ff8a32'])});
 await page.screenshot({path:info.outputPath('native-text-mixed-style-saved.png')});
});
