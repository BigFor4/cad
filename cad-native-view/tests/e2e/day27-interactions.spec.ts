import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
test.use({ trace: 'off', screenshot: 'off' });

test('middle drag and double middle preserve scale; wheel zooms; child visibility survives its parent and undo', async ({
  page,
}) => {
  const manifest = JSON.parse(await readFile('tests/fixtures/ecs-text.json', 'utf8'));
  // A color variant of the real centered-text fixture exercises texture tint vs source ink.
  manifest.texts[0].style = { ...manifest.texts[0].style, resolvedAci: 3 };
  manifest.scene.source = { format: 'SVG' };
  manifest.texts[1].style = { rgb: 0 };
  const json = Buffer.from(JSON.stringify(manifest)),
    header = Buffer.alloc(12);
  header.write('CADVIEW1');
  header.writeUInt32LE(json.length, 8);
  const packet = Buffer.concat([header, json, Buffer.alloc(-json.length & 3)]);
  await page.route('**/qa-text', (route) => route.fulfill({ body: packet }));
  await page.goto('/login');
  await page.evaluate(async () => {
    const capture = (modules) => {
      const previous = modules[1].Editor.prototype.addObject;
      modules[1].Editor.prototype.addObject = function (...args) {
        window.qaRuntime = this;
        return previous.apply(this, args);
      };
    };
    if (window.__cadNativeRuntime) capture(await window.__cadNativeRuntime);
    else
      window.addEventListener('cad-native-runtime-ready', () => {
        window.__cadNativeRuntime.then(capture);
      });
    const { createThreeEditor } = await import('/src/lib/threeEditor.ts');
    const host = document.createElement('div');
    host.id = 'qa-host';
    host.style.cssText = 'position:fixed;inset:0;z-index:1000;background:#111820';
    document.body.append(host);
    window.qaHandle = await createThreeEditor(host, {
      onSnapshot: (s) => {
        window.qaState = s;
      },
    });
    await window.qaHandle.loadDrawing(
      await (await fetch('/qa-text')).arrayBuffer(),
      'ecs-text.dwg',
    );
  });
  const camera = () =>
    page.evaluate(() => ({
      position: window.qaRuntime.camera.position.toArray(),
      quaternion: window.qaRuntime.camera.quaternion.toArray(),
    }));
  const before = await camera();
  await page.mouse.move(700, 500);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(800, 550, { steps: 5 });
  await page.mouse.up({ button: 'middle' });
  const panned = await camera();
  expect(panned.position[1]).toBeCloseTo(before.position[1], 7);
  expect(panned.quaternion).toEqual(before.quaternion);
  expect(
    Math.hypot(panned.position[0] - before.position[0], panned.position[2] - before.position[2]),
  ).toBeGreaterThan(1);
  await page.mouse.dblclick(800, 550, { button: 'middle' });
  expect((await camera()).position[1]).toBeCloseTo(before.position[1], 7);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await camera()).position[1]).toBeLessThan(before.position[1]);
  const visibility = await page.evaluate(async () => {
    const next = () => new Promise((resolve) => setTimeout(resolve, 100));
    const layer = window.qaState.layers.find((l) => l.children?.length);
    let node = layer.children[0];
    while (node.children?.length) node = node.children[0];
    const id = node.id;
    window.qaHandle.setLayerNodeVisible(id, false);
    await next();
    window.qaHandle.setLayerVisible(layer.id, false);
    window.qaHandle.setLayerVisible(layer.id, true);
    await next();
    const flatten = (nodes) => nodes.flatMap((n) => [n, ...flatten(n.children || [])]);
    const find = (nodes) => flatten(nodes).find((n) => n.id === id);
    const hidden = find(window.qaState.layers.flatMap((l) => l.children || [])).visible;
    const T = (await window.__cadNativeRuntime)[0];
    let target;
    window.qaRuntime.scene.traverse((o) => {
      if (
        `${o.userData.cadLayerId}/${(o.userData.cadInstancePath || []).join('/')}/entity/${o.userData.handle}` ===
        id
      )
        target = o;
    });
    const center = new T.Box3().setFromObject(target).getCenter(new T.Vector3());
    window.qaHandle.zoomLayerNode(id);
    const camera = window.qaRuntime.camera.position;
    const focusedHidden = Math.hypot(camera.x - center.x, camera.z - center.z) < 0.001;
    window.qaHandle.setLayerNodeVisible(id, true);
    await next();
    window.qaHandle.undo();
    await next();
    return {
      hidden,
      focusedHidden,
      undo: find(window.qaState.layers.flatMap((l) => l.children || [])).visible,
    };
  });
  expect(visibility).toEqual({ hidden: false, focusedHidden: true, undo: false });
  const properties = await page.evaluate(async () => {
    const next = () => new Promise((resolve) => setTimeout(resolve, 100));
    // Native ID is read from the fixture, rather than a generated mesh index.
    const text = window.qaRuntime.scene.getObjectByName('e2:text');
    const layerId = text.userData.cadLayerId;
    const key = `${layerId}/${(text.userData.cadInstancePath || []).join('/')}/entity/${text.userData.handle || text.userData.cadEntityId}`;
    window.qaHandle.selectLayerNode(key);
    await next();
    const values = () => Object.fromEntries(window.qaState.properties.map((p) => [p.key, p.value]));
    const before = values();
    window.qaHandle.setSelectionProperty('color', '#ff0000');
    await next();
    const edited = values().color;
    window.qaHandle.undo();
    await next();
    const restored = values().color;
    window.qaHandle.setSelectionProperty('positionX', Number(before.positionX) + 10);
    await next();
    const moved = values().positionX;
    window.qaHandle.undo();
    await next();
    return { before, edited, restored, moved, undone: values().positionX };
  });
  expect(properties.before.color).toBe('#00ff00');
  expect(Number(properties.before.positionX)).toBeCloseTo(249675.65411377908, 5);
  expect(Number(properties.before.positionY)).toBeCloseTo(49976.29639244851, 5);
  expect(properties.edited).toBe('#ff0000');
  expect(properties.restored).toBe('#00ff00');
  expect(Number(properties.moved)).toBeCloseTo(Number(properties.before.positionX) + 10, 5);
  expect(Number(properties.undone)).toBeCloseTo(Number(properties.before.positionX), 5);
  const blackInk = await page.evaluate(async () => {
    const object = window.qaRuntime.scene.getObjectByName('e4F01:text');
    const key = `${object.userData.cadLayerId}/${(object.userData.cadInstancePath || []).join('/')}/entity/${object.userData.handle || object.userData.cadEntityId}`;
    window.qaHandle.selectLayerNode(key);
    window.qaHandle.setSelectionProperty('color', '#ff0000');
    window.qaHandle.undo();
    const canvas = object.material.map.image;
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let visible = false;
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 3] > 200 && pixels[i] > 150) {
        visible = true;
        break;
      }
    const exported = window.qaHandle
      .snapshot()
      .entities.find((e) => e.geometry?.text === object.userData.cadText.geometry.text);
    return { visible, source: object.userData.textColor, exported: exported?.style.rgb };
  });
  expect(blackInk).toEqual({ visible: true, source: '#000000', exported: 0 });
  await page.evaluate(() => window.qaHandle.dispose());
});
