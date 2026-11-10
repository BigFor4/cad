import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { textRuntimeTranslations } from '../../src/i18n/textRuntime';

test.use({ trace: 'off', screenshot: 'off' });
async function openTextFixture(page: Page){
  page.on('pageerror',error=>console.error('Viewer runtime:',error.stack));
  const manifest=JSON.parse(await readFile('tests/fixtures/ecs-text.json','utf8'));
  const json=Buffer.from(JSON.stringify(manifest)), header=Buffer.alloc(12);
  header.write('CADVIEW1');header.writeUInt32LE(json.length,8);
  const packet=Buffer.concat([header,json,Buffer.alloc(-json.length&3)]);
  const id='11111111111111111111111111111111', job='22222222222222222222222222222222';
  const source={sourceVersionId:id,formatForm:'DWG',sha256:'0e66cbf4795b2c76e4448c47baf4896242fa88ededd351bef2b7e1f532cbf70c'};
  await page.addInitScript(()=>{
    localStorage.setItem('cad-native-view.locale','en');
    window.addEventListener('cad-native-runtime-ready',()=>{
      window.__cadNativeRuntime.then(modules=>{
        const previous=modules[1].Editor.prototype.addObject;
        modules[1].Editor.prototype.addObject=function(...args){window.qaRuntime=this;return previous.apply(this,args)};
      });
    });
  });
  await page.route('**/cad-api/**', async route=>{
    const path=new URL(route.request().url()).pathname.replace('/cad-api','');
    let data;
    if(path==='/auth/me')data={id:'qa',name:'Text QA',email:'qa@example.com',verified:true};
    else if(path==='/healthz')data={status:'ok'};
    else if(path===`/v1/drawings/${id}`)data={id,filename:'ecs-text-fixture.dwg',currentJobId:job,status:'ready',sourceVersionId:id};
    else if(path===`/v1/documents/${id}`)data=source;
    else if(path.endsWith('/artifacts/report.json'))data={url:'http://localhost:5173/qa/report'};
    else if(path.endsWith('/artifacts/view.cadview'))data={url:'http://localhost:5173/qa/view'};
    else if(path===`/v1/jobs/${job}`)data={id:job,status:'succeeded',generation:0,revision:1,artifacts:[{name:'view.cadview'},{name:'report.json'}]};
    else data={items:[],total:0};
    await route.fulfill({json:data});
  });
  await page.routeWebSocket('**/v1/events',socket=>socket.send(JSON.stringify({type:'ready'})));
  await page.route('**/qa/view',route=>route.fulfill({body:packet,contentType:'application/octet-stream'}));
  await page.route('**/qa/report',route=>route.fulfill({json:{metrics:{units:{unit:'drawing-unit'},layers:[],unsupportedTypes:{},complete:false},issues:[],export:{},complete:false}}));
  await page.goto('/viewer/'+id,{waitUntil:'domcontentloaded'});
  await expect(page.locator('.document-tab')).toContainText('ecs-text-fixture.dwg');
}

test('drawing background color changes immediately and survives reload',async({page},info)=>{
 await openTextFixture(page);
 await page.locator('.editor-settings summary').click();
 await page.getByLabel('Background color',{exact:true}).fill('#34495e');
 await expect.poll(()=>page.evaluate(()=>window.qaRuntime.scene.background.getHexString())).toBe('34495e');
 await page.screenshot({path:info.outputPath('custom-background.png')});
 await page.reload();
 await expect.poll(()=>page.evaluate(()=>window.qaRuntime?.scene.background?.getHexString())).toBe('34495e');
 await page.locator('.editor-settings summary').click();
 await expect(page.getByLabel('Background color',{exact:true})).toHaveValue('#34495e');
 const colorBox=await page.getByLabel('Background color',{exact:true}).boundingBox();expect(colorBox!.width).toBeLessThanOrEqual(40);
 await page.locator('.editor-settings').getByRole('checkbox',{name:/^Grid/}).click({timeout:10000});
 await expect(page.locator('.editor-settings').getByRole('checkbox',{name:/^Grid/})).toBeChecked();
 await page.locator('.editor-settings summary').click();
 await page.screenshot({path:info.outputPath('viewport-grid.png')});
 await page.mouse.move(700,500);await page.mouse.down({button:'middle'});await page.mouse.move(1000,650,{steps:5});await page.mouse.up({button:'middle'});
 await page.screenshot({path:info.outputPath('viewport-grid-panned.png')});
});

test('drawn text keeps mixed sizes when justified; context Resize and panel drag are text-specific', async ({page}, info) => {
  test.setTimeout(240_000);
  await openTextFixture(page);
  await page.getByRole('button',{name:'Draw',exact:true}).click();
  await page.getByRole('menuitem',{name:'Text',exact:true}).click();
  await page.mouse.move(400,350);await page.mouse.down();await page.mouse.move(850,500,{steps:8});await page.mouse.up();
  const text=page.locator('.oda-rich-text-content');
  await expect(text).toBeAttached();await text.focus();await page.keyboard.insertText('BIG small');
  await page.keyboard.press('Control+a');await page.getByLabel('Selected text size',{exact:true}).click();await page.getByLabel('Selected text size',{exact:true}).fill('600');
  await expect(text.locator('[data-cad-size="600"]')).toBeAttached();
  await text.click();await text.press('Control+End');
  for(let i=0;i<5;i++)await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(()=>page.evaluate(()=>window.getSelection()?.toString())).toBe('small');
  await page.getByLabel('Selected text size',{exact:true}).click();await page.getByLabel('Selected text size',{exact:true}).fill('300');
  await expect(text.locator('[data-cad-size="600"]')).toBeAttached();
  await expect(text.locator('[data-cad-size="300"]')).toBeAttached();
  for(const [locale,labels] of Object.entries(textRuntimeTranslations)){
    await page.locator('.locale-selector').selectOption(locale);
    await expect(page.getByRole('textbox',{name:labels['textRuntime.drawingText'],exact:true})).toBeAttached();
    // The text editor's own Save (aria-label), not the drawing's Save (Ctrl S) in the header.
    await expect(page.getByLabel(labels['textRuntime.save'],{exact:true})).toBeVisible();
  }
  await page.locator('.locale-selector').selectOption('en');
  await expect(text.locator('[data-cad-size="600"]')).toBeAttached();
  await page.getByLabel('Save',{exact:true}).click();
  await expect(text).toHaveCount(0);await page.keyboard.press('Enter');
  await page.getByRole('button',{name:'SELECT',exact:true}).click();
  const before=await page.evaluate(()=>{
    const runtime=window.qaRuntime;let found;
    runtime.scene.traverse(o=>{if(o.userData.richText&&!o.userData.nativeTextSourceHandle)found=o});
    window.qaText=found;
    return found?.userData.richText.paragraphs.flatMap(p=>p.runs).map(r=>({...r}));
  });
  expect(before?.map(r=>r.textSize)).toContain(600);expect(before?.map(r=>r.textSize)).toContain(300);
  // Runtime geometry only guides a real mouse click on an opaque glyph pixel.
  const locate=()=>page.evaluate(async()=>{
    const T=(await window.__cadNativeRuntime)[0];let mesh;
    window.qaText.traverse(o=>{if(o.material?.map?.image?.getContext)mesh=o});
    if(!mesh){
      window.qaText.traverse(o=>{if(!mesh&&o.userData.textFrameGlyph&&o.geometry?.attributes.position?.count)mesh=o});
      const pos=mesh.geometry.attributes.position,indices=mesh.geometry.index;
      const point=new T.Vector3();for(let i=0;i<3;i++)point.add(new T.Vector3().fromBufferAttribute(pos,indices?indices.getX(i):i));point.multiplyScalar(1/3);
      mesh.updateWorldMatrix(true,false);point.applyMatrix4(mesh.matrixWorld).project(window.qaRuntime.camera);
      const rect=document.querySelector('#viewport').getBoundingClientRect();
      return{x:rect.x+(point.x+1)*rect.width/2,y:rect.y+(1-point.y)*rect.height/2};
    }
    const canvas=mesh.material.map.image, pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
    let chosen=0;for(let i=0;i<canvas.width*canvas.height;i++)if(pixels[i*4+3]>220){chosen=i;break}
    const uv=new T.Vector3((chosen%canvas.width+.5)/canvas.width,1-(Math.floor(chosen/canvas.width)+.5)/canvas.height,0);
    const pos=mesh.geometry.attributes.position,tex=mesh.geometry.attributes.uv,index=mesh.geometry.index;
    let point;
    for(let i=0;i<(index?.count||pos.count);i+=3){
      const ids=[0,1,2].map(k=>index?index.getX(i+k):i+k), p=ids.map(k=>new T.Vector3(tex.getX(k),tex.getY(k),0));
      const bary=new T.Vector3();T.Triangle.getBarycoord(uv,...p,bary);
      if(Math.min(bary.x,bary.y,bary.z)>=-1e-6){point=new T.Vector3();ids.forEach((k,j)=>point.addScaledVector(new T.Vector3().fromBufferAttribute(pos,k),bary.getComponent(j)));break}
    }
    mesh.updateWorldMatrix(true,false);point.applyMatrix4(mesh.matrixWorld).project(window.qaRuntime.camera);
    const rect=document.querySelector('#viewport').getBoundingClientRect();
    return{x:rect.x+(point.x+1)*rect.width/2,y:rect.y+(1-point.y)*rect.height/2};
  });
  let click=await locate();
  await page.mouse.click(click.x,click.y);
  await expect.poll(()=>page.evaluate(()=>window.qaRuntime.selected?.userData?.text)).toBe('BIG small');
  expect(await page.evaluate(()=>{const h=window.qaRuntime.sceneHelpers.getObjectByName('Selection highlight');return h.children.length>0&&h.children.every(o=>o.material?.isLineMaterial||o.material?.isShaderMaterial)})).toBe(true);
  await page.mouse.move(click.x,click.y);for(let i=0;i<35;i++)await page.mouse.wheel(0,-120);await page.waitForTimeout(300);
  await page.mouse.move(700,90);await page.screenshot({path:info.outputPath('glyph-outline-closeup.png')});
  await page.getByRole('button',{name:'Zoom to drawing extents',exact:true}).click();click=await locate();
  await page.mouse.click(click.x,click.y);
  await page.mouse.click(click.x,click.y,{button:'right'});
  await expect(page.getByRole('menuitemcheckbox',{name:'Resize',exact:true})).toBeVisible();
  await page.getByRole('menuitemcheckbox',{name:'Resize',exact:true}).click();
  const grip=page.locator('.oda-text-width-grip');
  const gripBox=await grip.boundingBox();expect(gripBox).not.toBeNull();
  const widthBefore=await page.evaluate(()=>Math.abs(window.qaText.userData.editData.points[1].x-window.qaText.userData.editData.points[0].x));
  await page.mouse.click(gripBox.x+gripBox.width/2,gripBox.y+gripBox.height/2);
  await page.mouse.move(gripBox.x+gripBox.width/2+60,gripBox.y+gripBox.height/2,{steps:5});await page.mouse.click(gripBox.x+gripBox.width/2+60,gripBox.y+gripBox.height/2);
  await expect.poll(()=>page.evaluate(()=>Math.abs(window.qaText.userData.editData.points[1].x-window.qaText.userData.editData.points[0].x))).toBeGreaterThan(widthBefore);
  expect(await page.evaluate(()=>window.qaText.userData.richText.paragraphs.flatMap(p=>p.runs))).toEqual(before);
  await page.mouse.move(700,90);await page.screenshot({path:info.outputPath('drawn-text-selected.png')});
  await page.mouse.click(click.x,click.y,{button:'right'});
  await page.getByRole('menuitem',{name:'Properties',exact:true}).click();
  await expect(page.getByLabel('Justify',{exact:true})).toBeVisible();
  await page.getByLabel('Justify',{exact:true}).selectOption('2');
  await expect.poll(()=>page.evaluate(()=>window.qaText.userData.nativeTextPropertyEdits?.attachment)).toBe(2);
  const after=await page.evaluate(()=>window.qaText.userData.richText.paragraphs.flatMap(p=>p.runs));
  expect(after).toEqual(before);
  const separator=page.getByRole('separator',{name:'Resize Properties panel',exact:true});
  const oldWidth=Number(await separator.getAttribute('aria-valuenow'));
  await separator.focus();await page.keyboard.press('ArrowLeft');
  await expect(separator).not.toHaveAttribute('aria-valuenow',String(oldWidth));
  await page.screenshot({path:info.outputPath('justified-properties.png')});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.qaText.userData.nativeTextPropertyEdits?.attachment||1)).toBe(1);
  await page.getByLabel('Contents',{exact:true}).fill('BIG small!');
  await page.getByLabel('Contents',{exact:true}).press('Tab');
  await expect.poll(()=>page.evaluate(()=>window.qaText.userData.text)).toBe('BIG small!');
  await expect(page.getByLabel('Contents',{exact:true})).toBeEnabled();
  expect(await page.evaluate(()=>window.qaText.userData.richText.paragraphs.flatMap(p=>p.runs).map(r=>r.textSize))).toEqual(before.map(r=>r.textSize));
  await page.getByRole('button',{name:'Layers panel',exact:true}).click();
  const layers=page.getByRole('separator',{name:'Resize Layers panel',exact:true});
  await expect(layers).toBeVisible();
  const box=await layers.boundingBox(), initial=Number(await layers.getAttribute('aria-valuenow'));
  await page.mouse.move(box.x+box.width/2,box.y+40);await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+80,box.y+40,{steps:5});await page.mouse.up();
  await expect(layers).not.toHaveAttribute('aria-valuenow',String(initial));
  for(const width of [1600,1024,500]){
    await page.setViewportSize({width,height:1000});
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(width===500)await page.getByRole('button',{name:'Properties panel',exact:true}).click();
    await page.screenshot({path:info.outputPath(`panels-${width}.png`)});
  }
});

test('native ECS MTEXT Properties edits display text while retaining formatting and undo',async({page},info)=>{
  await openTextFixture(page);
  // This checks metadata/editing, not picking. Native identity comes from the
  // extracted ECS fixture; the authored-text test above uses physical picking.
  await page.evaluate(()=>{
    window.qaImportedText=window.qaRuntime.scene.getObjectByName('e639B:text');
    window.qaRuntime.selectObjects([window.qaImportedText]);
  });
  await page.getByRole('button',{name:'Properties panel',exact:true}).click();
  const contents=page.getByLabel('Contents',{exact:true});
  await expect(contents).toHaveValue('SMALL REV TRIANGLE FOR PAPERSPACE');
  await expect(contents).toBeEnabled();
  await contents.fill('SMALL REV TRIANGLE FOR PAPERSPACE QA');await contents.press('Tab');
  await expect(contents).toBeEnabled();
  await expect(contents).toHaveValue('SMALL REV TRIANGLE FOR PAPERSPACE QA');
  console.log('Native edit state',await page.evaluate(()=>{const selected=window.qaRuntime.selected;const candidates=[];window.qaRuntime.scene.traverse(o=>{if(o.userData.nativeTextSourceHandle)candidates.push({type:o.userData.entityType,text:o.userData.text,lines:o.userData.dxfTextLines?.length})});return{selected:{type:selected?.userData.entityType,hasLines:Boolean(selected?.userData.dxfTextLines),text:selected?.userData.text},candidates}}));
  console.log('Native edit alerts',await page.locator('[role=alert]').allTextContents());
  const edited=await page.evaluate(()=>({
    raw:window.qaRuntime.selected.userData.nativeTextOriginalText,
    glyphText:window.qaRuntime.selected.userData.dxfTextLines.map(line=>line.text).join(''),
    original:window.qaImportedText.userData.cadText.geometry.text,
  }));
  expect(edited.raw).toContain('\\fArial|b1');expect(edited.glyphText).toContain('QA');
  expect(edited.original).toBe('{\\fArial|b1|i0|c0|p34;SMALL REV TRIANGLE FOR PAPERSPACE}');
  await page.getByRole('button',{name:'Zoom to selected objects',exact:true}).click();
  await page.mouse.move(700,90);await page.screenshot({path:info.outputPath('native-mtext-properties.png')});
  await page.getByRole('button',{name:'Undo',exact:true}).click();
  await page.evaluate(()=>window.qaRuntime.selectObjects([window.qaImportedText]));
  await expect(contents).toHaveValue('SMALL REV TRIANGLE FOR PAPERSPACE');
});

test('legacy native multiline text offers Resize and keeps content and formatting after a physical grip edit',async({page},info)=>{
 await openTextFixture(page);
 await page.evaluate(()=>{window.qaImportedText=window.qaRuntime.scene.getObjectByName('e639B:text');window.qaRuntime.selectObjects([window.qaImportedText]);window.qaRuntime.focusTop(window.qaImportedText);});
 await page.getByRole('button',{name:'Properties panel',exact:true}).click();
 const contents=page.getByLabel('Contents',{exact:true});
 await expect(contents).toHaveValue('SMALL REV TRIANGLE FOR PAPERSPACE');
 const before=await contents.inputValue();
 const countBefore=await page.locator('.object-status').innerText();
 await page.getByRole('button',{name:'Resize',exact:true}).click();
 const grip=page.locator('.oda-text-width-grip');
 await expect(grip).toBeVisible();
 const box=await grip.boundingBox();
 const x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.click(x,y);await expect(page.getByText('Resize: move to the new bounds, then click to finish · Esc cancels',{exact:true})).toBeVisible();await page.mouse.move(x+50,y,{steps:6});await page.mouse.click(x+50,y);
 await expect(page.getByRole('button',{name:'Undo',exact:true})).toBeEnabled();
 await expect(contents).toHaveValue(before);
 await expect(page.locator('.object-status')).toHaveText(countBefore);
 const data=await page.evaluate(()=>({text:window.qaRuntime.selected.userData.text,runs:window.qaRuntime.selected.userData.richText.paragraphs.flatMap(p=>p.runs),lines:window.qaRuntime.selected.userData.dxfTextLines.map(l=>l.text).join('')}));
 expect(data.text).toBe(before);expect(data.lines.replace(/\s/g,'')).toBe(before.replace(/\s/g,''));expect(data.runs.every(r=>r.bold)).toBe(true);
 await page.mouse.move(700,90);await page.screenshot({path:info.outputPath('legacy-mtext-resized.png')});
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 await page.evaluate(()=>window.qaRuntime.selectObjects([window.qaImportedText]));await expect(contents).toHaveValue(before);
});
