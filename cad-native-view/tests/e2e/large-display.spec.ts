import { test, expect } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

test.use({ trace: 'off', screenshot: 'off' });

function packet(overview: boolean, tileCount = 1) {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const manifest = {
    schemaVersion: 'threejsview-v1',
    coordinates: { origin: [0, 0, 0], viewToWcs: identity },
    scene: {
      source: { format: 'DWG' },
      layers: [{ id: 'native-layer', name: 'Walls', sourceEntityCount: 1 }],
      units: { unit: 'mm' },
      entities: overview
        ? []
        : [
            {
              id: 'edge',
              handle: 'A1',
              layerId: 'native-layer',
              nativeType: 'LINE',
              instancePath: ['B1'],
              matrix: identity,
              geometry: {kind:'LINE',start:[0,0,0],end:[100,100,0]},
            },
          ],
    },
    objects: [
      {
        id: 'line',
        entityId: 'edge',
        layerId: 'native-layer',
        kind: 'LineSegments',
        visible: true,
        positions: { type: 'Float32Array', offset: 0, length: 12, itemSize: 3 },
        style: { rgb: 0xffffff },
        ...(overview ? { role: 'overview', tileId: 'tile-0000.cadview' } : {}),
      },
    ],
    texts: [],
    fonts: [],
    snapData: { entities: [] },
    ...(overview
      ? {
          largeDisplay: {
            sourceEntities: tileCount,
            tiles: Array.from({ length: tileCount }, (_, index) => ({
              name: 'tile-' + String(index).padStart(4, '0') + '.cadview',
              count: 1,
              bounds: [[0, 0, 0], [100, 100, 0]],
            })),
          },
        }
      : {}),
  };
  const json = Buffer.from(JSON.stringify(manifest));
  const head = Buffer.alloc(12);
  head.write('CADVIEW1');
  head.writeUInt32LE(json.length, 8);
  const floats = Buffer.alloc(48);
  [0, 0, 0, 100, 100, 0, 100, 0, 0, 0, 100, 0].forEach((v, i) => floats.writeFloatLE(v, i * 4));
  const expanded = Buffer.concat([head, json, Buffer.alloc(-json.length & 3), floats]);
  const compressedHead = Buffer.alloc(12);
  compressedHead.write('CADVIEWZ');
  compressedHead.writeUInt32LE(expanded.length, 8);
  return Buffer.concat([compressedHead, gzipSync(expanded)]);
}

test('compressed overview loads native detail by viewport and blocks incomplete exports', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route('**/qa-packet/*', async (route) => {
    requests.push(route.request().url().split('/').pop()!);
    await route.fulfill({
      body: packet(route.request().url().endsWith('root')),
      contentType: 'application/octet-stream',
    });
  });
  await page.goto('/login');
  await page.evaluate(async () => {
    const { createThreeEditor } = await import('/src/lib/threeEditor.ts');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#111820';
    document.body.append(host);
    const state = window as unknown as {
      qaEditor: Awaited<ReturnType<typeof createThreeEditor>>;
      qaSnapshot: unknown;
    };
    state.qaEditor = await createThreeEditor(host, {
      onSnapshot: (snapshot) => {
        state.qaSnapshot = snapshot;
      },
    });
    await state.qaEditor.loadDrawing(
      await (await fetch('/qa-packet/root')).arrayBuffer(),
      'large.dwg',
      async (name, signal) => (await fetch('/qa-packet/' + name, { signal })).arrayBuffer(),
    );
  });
  await expect.poll(() => requests.includes('tile-0000.cadview')).toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = window as unknown as { qaSnapshot: { layers: { children?: unknown[] }[] } };
        return state.qaSnapshot.layers[0].children?.length || 0;
      }),
    )
    .toBe(1);
  const result = await page.evaluate(() => {
    const state = window as unknown as {
      qaSnapshot: { objectCount: number; readOnlyDisplay: boolean };
      qaEditor: { snapshot: () => unknown; command: (value: string) => boolean };
    };
    let blocked = false;
    try {
      state.qaEditor.snapshot();
    } catch {
      blocked = true;
    }
    return {
      blocked,
      line: state.qaEditor.command('LINE'),
      count: state.qaSnapshot.objectCount,
      readOnly: state.qaSnapshot.readOnlyDisplay,
    };
  });
  expect(result).toEqual({ blocked: true, line: false, count: 1, readOnly: true });
  const size=page.viewportSize()!;
  await page.mouse.click(size.width/2,size.height/2);
  await expect(page.locator('.oda-move-source-grip[data-snap-type="endpoint"]')).toHaveCount(2);
  await expect(page.locator('.oda-move-source-grip[data-snap-type="midpoint"]')).toHaveCount(1);
  await page.evaluate(() =>
    (window as unknown as { qaEditor: { dispose: () => void } }).qaEditor.dispose(),
  );
});

test('all six small visible regions load without the former four-region cutoff', async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route('**/qa-packet/*', async (route) => {
    requests.push(route.request().url().split('/').pop()!);
    await route.fulfill({
      body: packet(route.request().url().endsWith('root'), 6),
      contentType: 'application/octet-stream',
    });
  });
  await page.goto('/login');
  await page.evaluate(async () => {
    const { createThreeEditor } = await import('/src/lib/threeEditor.ts');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#111820';
    document.body.append(host);
    const state = window as unknown as {
      qaEditor: Awaited<ReturnType<typeof createThreeEditor>>;
      qaSnapshot: unknown;
    };
    state.qaEditor = await createThreeEditor(host, {
      onSnapshot: (snapshot) => {
        state.qaSnapshot = snapshot;
      },
    });
    await state.qaEditor.loadDrawing(
      await (await fetch('/qa-packet/root')).arrayBuffer(),
      'large.dwg',
      async (name, signal) => (await fetch('/qa-packet/' + name, { signal })).arrayBuffer(),
    );
  });
  await expect.poll(() => new Set(requests.filter(name => name.endsWith('.cadview'))).size).toBe(6);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const state = window as unknown as { qaSnapshot: { layers: { children?: unknown[] }[] } };
        return state.qaSnapshot.layers[0].children?.length || 0;
      }),
    )
    .toBe(1);
  const result = await page.evaluate(() => {
    const state = window as unknown as {
      qaSnapshot: { objectCount: number; readOnlyDisplay: boolean };
      qaEditor: { snapshot: () => unknown; command: (value: string) => boolean };
    };
    let blocked = false;
    try {
      state.qaEditor.snapshot();
    } catch {
      blocked = true;
    }
    return {
      blocked,
      line: state.qaEditor.command('LINE'),
      count: state.qaSnapshot.objectCount,
      readOnly: state.qaSnapshot.readOnlyDisplay,
    };
  });
  expect(result).toEqual({ blocked: true, line: false, count: 6, readOnly: true });
  await page.evaluate(() =>
    (window as unknown as { qaEditor: { dispose: () => void } }).qaEditor.dispose(),
  );
});

test('compressed packet rejects a forged expansion length', async ({ page }) => {
  const bytes = packet(true);
  bytes.writeUInt32LE(1024 ** 3, 8);
  await page.route('**/qa-packet/bad', (route) => route.fulfill({ body: bytes }));
  await page.goto('/login');
  const error = await page.evaluate(async () => {
    const { unpackView } = await import('/cad-native/threejsview.mjs');
    try {
      await unpackView(await (await fetch('/qa-packet/bad')).arrayBuffer());
      return '';
    } catch (e) {
      return String(e);
    }
  });
  expect(error).toContain('expansion limit');
});

test('native lettering remains visible while zoom unloads geometry detail', async ({ page }, info) => {
  const output = info.outputPath('persistent-text.cadview');
  execFileSync(process.env.CAD_TEST_PYTHON || 'python', ['-X', 'utf8', '-c',
    'import json,sys;from cad_native.view import build_view;from cad_native.text_overview import TextOverview;s=json.load(open(sys.argv[1],encoding="utf8"));m,_=build_view(s);b=TextOverview(m["coordinates"]["origin"],s["layers"],s["source"]);[b.add(t) for t in m["texts"]];b.write(sys.argv[2])',
    resolve('../cad-native-converter/tests/fixtures/ecs-native-text.json'), output], { cwd: resolve('../cad-native-converter') });
  const overlay = await readFile(output);
  let requests = 0;
  await page.route('**/qa-persistent/*', async route => {
    const name = route.request().url().split('/').pop();
    if (name === 'text-overview.cadview') requests++;
    await route.fulfill({ body: name === 'text-overview.cadview' ? overlay : packet(name === 'root') });
  });
  await page.goto('/login');
  await page.evaluate(async () => {
    const { createThreeEditor } = await import('/src/lib/threeEditor.ts');
    const bridge = await import('/cad-native/threejsview.mjs');
    const THREE = await import('/Three/build/three.module.js');
    const source = bridge.decodeView(await bridge.unpackView(await (await fetch('/qa-persistent/root')).arrayBuffer()));
    const letters = bridge.decodeView(await bridge.unpackView(await (await fetch('/qa-persistent/text-overview.cadview')).arrayBuffer()));
    source.manifest.scene.layers=letters.manifest.scene.layers;
    source.manifest.largeDisplay.textOverlay = 'text-overview.cadview';
    // Repack the tiny overview fixture with the new permanent lettering reference.
    const json = new TextEncoder().encode(JSON.stringify(source.manifest));
    const bytes = new Uint8Array(12 + Math.ceil(json.length / 4) * 4 + source.binaryLength);
    bytes.set(new TextEncoder().encode('CADVIEW1')); new DataView(bytes.buffer).setUint32(8, json.length, true); bytes.set(json, 12);
    bytes.set(new Uint8Array(source.values(source.manifest.objects[0].positions).buffer).slice(-source.binaryLength), 12 + Math.ceil(json.length / 4) * 4);
    const host = document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:1000;background:#111820';document.body.append(host);
    let runtime;
    const original = THREE.Object3D.prototype.add;
    THREE.Object3D.prototype.add = function(...objects) { if (this.type === 'Scene') runtime=this; return original.apply(this, objects); };
    const editor = await createThreeEditor(host, {onSnapshot:snapshot=>window.qaPersistentSnapshot=snapshot});
    const modules=await window.__cadNativeRuntime;
    let engine;
    const add=modules[1].Editor.prototype.addObject;
    modules[1].Editor.prototype.addObject=function(...objects){engine=this;return add.apply(this,objects);};
    window.qaPersistent = { editor, get scene() { return runtime; },get engine(){return engine;} };
    await editor.loadDrawing(bytes.buffer, 'native-lettering.dwg', async (name,signal)=>(await fetch('/qa-persistent/'+name,{signal})).arrayBuffer());
  });
  const status = () => page.evaluate(() => {
    let count = 0;
    window.qaPersistent.scene?.traverse(o => { if (o.userData.cadPersistentText && o.visible) count += o.count; });
    return count;
  });
  await expect.poll(status).toBeGreaterThan(10);
  const count = await status();
  await page.mouse.move(400, 300); await page.mouse.wheel(0, 1500);
  await expect.poll(status).toBe(count);
  await page.mouse.wheel(0, -1800);
  await expect.poll(status).toBe(count);
  expect(requests).toBe(2); // One fixture metadata read plus one production overlay load.
  const click = await page.evaluate(()=>{
    const state=window.qaPersistent;
    const root=state.scene.children.find(o=>o.userData.cadTextSelection);
    state.engine.focusTop(root);
    const batch=root.children.find(o=>o.userData.cadLabelIds);
    const p=batch.geometry.attributes.position,matrix=new (batch.matrix.constructor)();batch.getMatrixAt(0,matrix);
    const v=new (batch.position.constructor)().fromBufferAttribute(p,0).add(new (batch.position.constructor)().fromBufferAttribute(p,1)).add(new (batch.position.constructor)().fromBufferAttribute(p,2)).multiplyScalar(1/3).applyMatrix4(matrix).applyMatrix4(batch.matrixWorld).project(state.engine.camera);
    return {x:(v.x+1)*innerWidth/2,y:(1-v.y)*innerHeight/2};
  });
  await page.mouse.click(click.x,click.y);
  await expect.poll(()=>page.evaluate(()=>window.qaPersistentSnapshot.selection.length)).toBe(1);
  await expect(page.locator('.oda-move-source-grip')).not.toHaveCount(0);
  const color=await page.evaluate(()=>{
    const root=window.qaPersistent.scene.children.find(o=>o.userData.cadTextSelection);
    return root.children.filter(o=>o.userData.cadLabelIds).some(o=>o.instanceColor.array.some((value,i)=>value!==o.userData.cadBaseColors[i]));
  });
  expect(color).toBe(true);
  const layer=await page.evaluate(()=>window.qaPersistentSnapshot.selection[0].layer);
  expect(layer).not.toBe('Markup');
  await page.evaluate(()=>{
    const state=window.qaPersistent,root=state.scene.children.find(o=>o.userData.cadTextSelection);
    const batch=root.children.find(o=>o.userData.cadLabelIds);
    state.editor.selectLayerNode(batch.userData.cadLayerId);
  });
  await expect.poll(()=>page.evaluate(()=>window.qaPersistentSnapshot.selection.length)).toBeGreaterThan(1);
  await page.evaluate(() => window.qaPersistent.editor.dispose());
});

test('window selecting 2000 native labels reuses GPU colors without per-label overlays', async ({page},info)=>{
  const output=info.outputPath('many-labels.cadview');
  execFileSync(process.env.CAD_TEST_PYTHON||'python',['-X','utf8','-c',[
    'import json,sys',
    'from cad_native.view import build_view',
    'from cad_native.text_overview import TextOverview',
    's=json.load(open(sys.argv[1],encoding="utf8"));m,_=build_view(s);t=m["texts"][0];b=TextOverview(m["coordinates"]["origin"],s["layers"],s["source"])',
    'bounds=t["layout"]["inkBounds"];w=bounds[2]-bounds[0];h=bounds[3]-bounds[1]',
    'for i in range(2000):',
    ' p={**t,"entityId":str(i),"matrix":list(t["matrix"])};p["matrix"][3]+=(i%40)*w*1.1;p["matrix"][7]+=(i//40)*h*2;b.add(p)',
    'b.write(sys.argv[2])',
  ].join('\n'),resolve('../cad-native-converter/tests/fixtures/ecs-native-text.json'),output],{cwd:resolve('../cad-native-converter')});
  const bytes=await readFile(output);
  await page.route('**/qa-many',route=>route.fulfill({body:bytes}));
  await page.goto('/login');
  await page.evaluate(async()=>{
    const {createThreeEditor}=await import('/src/lib/threeEditor.ts');
    const host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:1000;background:#111820';document.body.append(host);
    const handle=await createThreeEditor(host,{onSnapshot:s=>window.qaManySnapshot=s});
    const modules=await window.__cadNativeRuntime;let engine;
    const add=modules[1].Editor.prototype.addObject;
    modules[1].Editor.prototype.addObject=function(...objects){engine=this;return add.apply(this,objects);};
    // The actual text instance packet is already a read-only display. This
    // synthetic overview flag selects the same permanent text integration.
    const bridge=await import('/cad-native/threejsview.mjs');
    const decoded=bridge.decodeView(await bridge.unpackView(await(await fetch('/qa-many')).arrayBuffer()));
    const saved=decoded.manifest.textInstances;decoded.manifest.textInstances=[];
    decoded.manifest.largeDisplay={sourceEntities:2000,tiles:[],textOverlay:'text-overview.cadview'};
    const data=new TextEncoder().encode(JSON.stringify(decoded.manifest));const packet=new Uint8Array(12+Math.ceil(data.length/4)*4);
    packet.set(new TextEncoder().encode('CADVIEW1'));new DataView(packet.buffer).setUint32(8,data.length,true);packet.set(data,12);
    window.qaMany={handle,get engine(){return engine;}};
    await handle.loadDrawing(packet.buffer,'many-native-labels.dwg',async()=>(await(await fetch('/qa-many')).arrayBuffer()));
  });
  await expect.poll(()=>page.evaluate(()=>window.qaMany.engine?.scene.children.some(o=>o.userData.cadTextSelection))).toBe(true);
  await page.evaluate(()=>{const e=window.qaMany.engine;e.focusTop(e.scene.children.find(o=>o.userData.cadTextSelection));window.qaMany.handle.command('ZOOM OUT');window.qaMany.handle.command('ZOOM OUT');});
  const size=page.viewportSize()!,started=Date.now();
  await page.mouse.move(5,5);await page.mouse.down();await page.mouse.move(size.width-5,size.height-5,{steps:5});await page.mouse.up();
  await expect.poll(()=>page.evaluate(()=>window.qaManySnapshot.selection.length)).toBe(2000);
  const elapsed=Date.now()-started;
  expect(elapsed).toBeLessThan(1500);
  const overlays=await page.evaluate(()=>{let count=0;window.qaMany.engine.sceneHelpers.traverse(o=>{if(o.userData.highlightSource)count++;});return count;});
  expect(overlays).toBe(0);
  console.log('2000-label selection including browser input and snapshot:',elapsed,'ms');
  await page.screenshot({path:info.outputPath('bulk-native-text-selected.png')});
  await page.evaluate(()=>window.qaMany.handle.dispose());
});
