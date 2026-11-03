import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
async function openTextFixture(page: Page, multiline = false) {
  page.on('pageerror', (error) => console.error('Viewer runtime:', error.message));
  const manifest = JSON.parse(await readFile('tests/fixtures/ecs-text.json', 'utf8'));
  if (multiline) {
    const item = manifest.texts[0],
      source = manifest.scene.entities.find((e) => e.id === item.entityId);
    item.geometry = {
      ...item.geometry,
      kind: 'MTEXT',
      text: '1-RWB6\\P1-RWB6',
      rectangleWidth: 2000,
      attachment: 1,
    };
    source.nativeType = 'MTEXT';
    source.geometry = { ...item.geometry };
    const second = item.layout.lines[0].map((c) => ({
      ...c,
      y: c.y - 800,
      family: 'LiberationSerif',
      height: c.height * 0.7,
      fontSize: c.fontSize * 0.7,
    }));
    item.layout.lines.push(second);
    item.layout.inkBounds[1] -= 800;
    item.displayText = '1-RWB6\n1-RWB6';
    item.textFormat = 'rich';
    item.textIssues = [];
  }
  const json = Buffer.from(JSON.stringify(manifest)),
    header = Buffer.alloc(12);
  header.write('CADVIEW1');
  header.writeUInt32LE(json.length, 8);
  const packet = Buffer.concat([header, json, Buffer.alloc(-json.length & 3)]);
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
      data = { url: 'http://localhost:5173/qa/report' };
    else if (path.endsWith('/artifacts/view.cadview'))
      data = { url: 'http://localhost:5173/qa/view' };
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
  await page.goto('/viewer/' + id, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.document-tab')).toContainText('ecs-text-fixture.dwg');
}

for (const width of [1440, 768, 500])
  test(`ribbon and group/explode at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 1000 });
    await openTextFixture(page);
    const failures: string[] = [];
    page.on('pageerror', (e) => failures.push(e.message));
    const tabs = page.getByRole('tablist', { name: 'CAD ribbon tabs' });
    await tabs.getByRole('tab', { name: 'View', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Zoom in', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await page.getByRole('button', { name: 'Previous view', exact: true }).click();
    await tabs.getByRole('tab', { name: 'Manage', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Show all layers', exact: true })).toBeVisible();
    await tabs.getByRole('tab', { name: 'Output', exact: true }).click();
    await expect(
      page.locator('.ribbon-tools').getByRole('button', { name: 'Export drawing', exact: true }),
    ).toBeEnabled();
    await page.screenshot({ path: info.outputPath(`output-${width}.png`) });
    if (width === 1440) {
      await page.getByRole('button', { name: 'Export vector PDF', exact: true }).click();
      await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue('PDF');
      await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    }
    await tabs.getByRole('tab', { name: 'Home', exact: true }).click();
    await page.evaluate(() => {
      const objects = [];
      window.qaRuntime.scene.traverse((o) => {
        if (o.userData.cadText) objects.push(o);
      });
      window.qaRuntime.selectObjects(objects.slice(0, 2));
    });
    await page.getByRole('button', { name: 'Properties panel', exact: true }).click();
    const inspector = page.getByRole('complementary', { name: 'Properties panel' });
    await expect(
      inspector.getByRole('button', { name: 'Group layers', exact: true }),
    ).toBeEnabled();
    const before = await page.evaluate(async () => {
      const T = (await window.__cadNativeRuntime)[0];
      return window.qaRuntime.selected.getWorldPosition(new T.Vector3()).toArray();
    });
    await inspector.getByRole('button', { name: 'Group layers', exact: true }).click();
    await expect(inspector.getByRole('button', { name: 'Explode', exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.qaRuntime.selected.userData.drawType)).toBe(
      'drawing-group',
    );
    await page.evaluate(() => window.qaRuntime.focusTop(window.qaRuntime.selected));
    await page.screenshot({ path: info.outputPath(`group-${width}.png`) });
    await inspector.getByRole('button', { name: 'Explode', exact: true }).click();
    await expect(
      inspector.getByRole('button', { name: 'Group layers', exact: true }),
    ).toBeVisible();
    const after = await page.evaluate(async () => {
      const T = (await window.__cadNativeRuntime)[0];
      return window.qaRuntime.selected.getWorldPosition(new T.Vector3()).toArray();
    });
    expect(after).toEqual(before);
    await page.evaluate(() => window.qaRuntime.undo());
    await expect(inspector.getByRole('button', { name: 'Explode', exact: true })).toBeVisible();
    if (width === 1440) {
      await inspector.getByRole('button', { name: 'Edit text in block', exact: true }).click();
      const picker = page.getByRole('dialog');
      await expect(picker.locator('.block-text-picker button')).toHaveCount(2);
      await picker.locator('.block-text-picker button').first().click();
      await expect(picker).toHaveCount(0);
      expect(await page.evaluate(() => Boolean(window.qaRuntime.selected.userData.cadText))).toBe(
        true,
      );
    }
    expect(failures).toEqual([]);
  });

test('native multiline Explode preserves text, styles and placement in export', async ({
  page,
}, info) => {
  await openTextFixture(page, true);
  await page.evaluate(() =>
    window.qaRuntime.selectObjects([window.qaRuntime.scene.getObjectByName('e2:text')]),
  );
  await page.getByRole('button', { name: 'Properties panel', exact: true }).click();
  const inspector = page.getByRole('complementary', { name: 'Properties panel' });
  await expect(inspector.getByRole('button', { name: 'Explode', exact: true })).toBeVisible();
  await expect(inspector.getByRole('button', { name: 'Resize', exact: true })).toBeVisible();
  await page.evaluate(() => {
    const source = window.qaRuntime.selected;
    window.qaSource = source;
  });
  await inspector.getByRole('button', { name: 'Explode', exact: true }).click();
  await expect(inspector.getByRole('button', { name: 'Group layers', exact: true })).toBeVisible();
  const result = await page.evaluate(async () => {
    const modules = await window.__cadNativeRuntime,
      editor = window.qaRuntime;
    const parts = [];
    editor.scene.traverse((o) => {
      if (o.userData.cadText && o.userData.handle?.includes(':line:')) parts.push(o);
    });
    window.qaParts = parts;
    const snapshot = modules[3].captureSnapshot(editor.scene, modules[0]);
    const source = window.qaSource,
      worldFromView = editor.scene.userData.cadCoordinates.viewToWcs;
    const inverse = new modules[0].Matrix4()
      .fromArray(
        Array.from({ length: 16 }, (_, i) => worldFromView[(i % 4) * 4 + Math.floor(i / 4)]),
      )
      .invert();
    const entities = snapshot.entities.filter((e) => e.id.includes(':line:'));
    const baselineErrors = entities.map((entity, i) => {
      const m = new modules[0].Matrix4().fromArray(
        Array.from({ length: 16 }, (_, j) => entity.matrix[(j % 4) * 4 + Math.floor(j / 4)]),
      );
      const actual = new modules[0].Vector3(0, -entity.geometry.height, 0)
        .applyMatrix4(m)
        .applyMatrix4(inverse);
      const first = source.userData.cadTextLayout.lines[i][0];
      const expected = new modules[0].Vector3(first.x, first.y, 0).applyMatrix4(source.matrixWorld);
      return actual.distanceTo(expected);
    });
    return {
      baselineErrors,
      parts: parts.map((o) => ({
        id: o.uuid,
        text: o.userData.cadText.displayText,
        matrix: o.matrixWorld.toArray(),
      })),
      entities: snapshot.entities.filter((e) => e.id.includes(':line:')),
    };
  });
  expect(Math.max(...result.baselineErrors)).toBeLessThan(0.001);
  expect(result.parts).toHaveLength(2);
  expect(result.entities).toHaveLength(2);
  expect(result.parts.map((o) => o.text)).toEqual(['1-RWB6', '1-RWB6']);
  expect(result.entities[0].geometry.text).toContain('Arial');
  expect(result.entities[1].geometry.text).toContain('Times New Roman');
  expect(result.parts[0].matrix).not.toEqual(result.parts[1].matrix);
  await page.evaluate(() => window.qaRuntime.focusTop(window.qaParts[0]));
  await page.screenshot({ path: info.outputPath('exploded-native-text.png') });
  await page.evaluate(() => window.qaRuntime.undo());
  await expect(inspector.getByRole('button', { name: 'Explode', exact: true })).toBeVisible();
});

test('MOVE previews a ghost while the source stays in place; second click commits and Undo restores', async ({
  page,
}) => {
  await openTextFixture(page);
  const before = await page.evaluate(() => {
    const e = window.qaRuntime,
      object = e.scene.getObjectByName('e2:text');
    window.qaMove = object;
    e.selectObjects([object]);
    object.updateWorldMatrix(true, false);
    const before = object.matrixWorld.toArray();
    e.startCadTransform('move');
    e.handleCadTransformInput('#0,0');
    return before;
  });
  await page.mouse.move(700, 450);
  await expect
    .poll(() =>
      page.evaluate(() => window.qaRuntime.sceneHelpers.getObjectByName('Move preview')?.visible),
    )
    .toBe(true);
  expect(await page.evaluate(() => window.qaMove.matrixWorld.toArray())).toEqual(before);
  await page.mouse.click(700, 450);
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(window.qaMove.matrixWorld.toArray())))
    .not.toBe(JSON.stringify(before));
  await page.evaluate(() => window.qaRuntime.undo());
  const after = await page.evaluate(() => {
    window.qaMove.updateWorldMatrix(true, false);
    return window.qaMove.matrixWorld.toArray();
  });
  after.forEach((v, i) => expect(v).toBeCloseTo(before[i], 6));
});

test('curve grips start Move, highlight toolbar and context menu, and expose frame timing',async({page},info)=>{
 await openTextFixture(page);
 await page.evaluate(async()=>{
  const [THREE]=await window.__cadNativeRuntime,engine=window.qaRuntime;
  const make=(kind,sweep)=>{const points=[];for(let i=0;i<=96;i++){const a=sweep*i/96;points.push(new THREE.Vector3(100*Math.cos(a),0,100*Math.sin(a)));}const object=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({color:0xffffff}));object.userData.entityType=kind;object.userData.handle=kind;engine.addObject(object);return object;};
  window.qaCurveCircle=make('CIRCLE',Math.PI*2);window.qaCurveArc=make('ARC',Math.PI);window.qaCurveArc.visible=false;
  engine.select(window.qaCurveCircle);engine.focusTop(window.qaCurveCircle);
 });
 await expect(page.locator('.oda-move-source-grip')).toHaveCount(5);
 await expect(page.locator('.oda-move-source-grip[data-snap-type="center"]')).toHaveCount(1);
 await expect(page.locator('.oda-move-source-grip[data-snap-type="quadrant"]')).toHaveCount(4);
 await expect(page.locator('.three-host #info')).toBeVisible();
 await expect(page.locator('.three-host #info')).toContainText('CPU frame');
 const box=await page.locator('.oda-move-source-grip[data-snap-type="quadrant"]').first().boundingBox();
 await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height/2);
 await expect(page.getByRole('button',{name:'MOVE',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('button',{name:'SELECT',exact:true})).toHaveAttribute('aria-pressed','false');
 await page.mouse.click(600,400,{button:'right'});
 await expect(page.getByRole('menuitem',{name:'Move',exact:true})).toHaveAttribute('aria-current','true');
 await page.screenshot({path:info.outputPath('curve-move-active-stats.png')});
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{window.qaCurveCircle.visible=false;window.qaCurveArc.visible=true;window.qaRuntime.signals.sceneGraphChanged.dispatch();window.qaRuntime.select(window.qaCurveArc);});
 await expect(page.locator('.oda-move-source-grip')).toHaveCount(3);
 await expect(page.locator('.oda-move-source-grip[data-snap-type="endpoint"]')).toHaveCount(2);
 await expect(page.locator('.oda-move-source-grip[data-snap-type="midpoint"]')).toHaveCount(1);
 await page.evaluate(async()=>{const [T]=await window.__cadNativeRuntime;window.qaCurveArc.userData.drawType='arc';window.qaCurveArc.userData.editData={type:'arc',points:[new T.Vector3(100,0,0),new T.Vector3(80,0,60),new T.Vector3(-100,0,0)]};window.qaRuntime.signals.sceneGraphChanged.dispatch();});
 await expect(page.locator('.oda-move-source-grip')).toHaveCount(3);
 await page.screenshot({path:info.outputPath('curve-three-points.png')});
 const midpoint=await page.locator('.oda-move-source-grip[data-snap-type="midpoint"]').boundingBox();
 await page.mouse.click(midpoint!.x+midpoint!.width/2,midpoint!.y+midpoint!.height/2);
 await expect(page.getByRole('button',{name:'MOVE',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('hold and draw restores blue/window and green/crossing lasso without Alt',async({page},info)=>{
 await openTextFixture(page);
 const positions=await page.evaluate(async()=>{
  const [T]=await window.__cadNativeRuntime,e=window.qaRuntime;
  const group=new T.Group();
  for(const [name,a,b] of [['lasso-left',-80,-40],['lasso-right',40,80]]){const line=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(a,0,0),new T.Vector3(b,0,0)]),new T.LineBasicMaterial({color:0xffffff}));line.name=name;line.userData.odaEditorCreated=true;line.userData.editData={type:'line',points:[new T.Vector3(a,0,0),new T.Vector3(b,0,0)]};group.add(line);}
  e.addObject(group);e.deselect();e.focusTop(group);e.signals.selectionSetChanged.add(objects=>window.qaLassoNames=objects.map(o=>o.name));
  const rect=document.querySelector('.three-host').getBoundingClientRect();const project=x=>{const p=new T.Vector3(x,0,0).project(e.camera);return {x:rect.x+(p.x+1)*rect.width/2,y:rect.y+(1-p.y)*rect.height/2};};
  return {left:project(-80),right:project(80)};
 });
 const x1=Math.min(positions.left.x,positions.right.x)-25,x2=Math.max(positions.left.x,positions.right.x)+25,y=positions.left.y;
 const expected=positions.left.x<positions.right.x?'lasso-left':'lasso-right';
 for(const crossing of [false,true]){
  await page.evaluate(()=>window.qaRuntime.deselect());
  const path=crossing?[[x2,y-55],[x1,y-55],[x1,y+75],[x2,y-55]]:[[x1,y-55],[x2,y-55],[x1,y+75],[x1,y-55]];
  await page.mouse.move(path[0][0],path[0][1]);await page.mouse.down();
  for(const p of path.slice(1))await page.mouse.move(p[0],p[1],{steps:12});
  const lasso=page.locator('.oda-selection-lasso polygon');await expect(lasso).toHaveAttribute('stroke',crossing?'#34b96a':'#3b82f6');
  await page.screenshot({path:info.outputPath(crossing?'lasso-crossing.png':'lasso-window.png')});
  await page.mouse.up();await expect.poll(()=>page.evaluate(()=>window.qaLassoNames)).toEqual([expected]);
 }
});
