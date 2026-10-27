import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

test.use({ trace: 'off', screenshot: 'off' });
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

test('compiled upload rows are selectable individually with glyph contours; cable strokes stay separate', async ({
  page,
}, info) => {
  const output = info.outputPath('ecs.cadview');
  execFileSync(
    process.env.CAD_TEST_PYTHON || 'python',
    [
      '-c',
      'import json,sys;from cad_native.view import write_view;write_view(json.load(open(sys.argv[1])),sys.argv[2],compressed=True)',
      resolve('../cad-native-converter/tests/fixtures/ecs-text-cables.json'),
      output,
    ],
    { cwd: resolve('../cad-native-converter') },
  );
  const packet = await readFile(output);
  await openTextFixture(page, packet);
  const note = await page.evaluate(() => {
    const parts = [];
    window.qaRuntime.scene.traverse((o) => {
      if (o.userData.cadText?.parentTextEntityId && o.userData.handle?.startsWith('18C7D:'))
        parts.push(o);
    });
    window.qaText = parts.find((o) => o.userData.text === 'NOTES:');
    window.qaRuntime.focusTop(window.qaText);
    return {
      count: parts.length,
      group: window.qaText.userData.cadTreePath.at(-1),
      parent: window.qaText.userData.cadText.parentTextEntityId,
    };
  });
  expect(note.count).toBeGreaterThan(20);
  expect(
    await page.evaluate(
      () =>
        Boolean(window.qaText.geometry.getAttribute('cadTextContourPosition')) &&
        !window.qaText.material.map,
    ),
  ).toBe(true);
  expect(note.group).toBe('MTEXT:18C7D');
  const pixel = await page.evaluate(async () => {
    const T = (await window.__cadNativeRuntime)[0],
      mesh = window.qaText,
      pos = mesh.geometry.attributes.position,
      index = mesh.geometry.index,
      point = new T.Vector3();
    for (let i = 0; i < 3; i++)
      point.add(new T.Vector3().fromBufferAttribute(pos, index ? index.getX(i) : i));
    point.multiplyScalar(1 / 3);
    mesh.updateWorldMatrix(true, false);
    point.applyMatrix4(mesh.matrixWorld).project(window.qaRuntime.camera);
    const rect = document.querySelector('#viewport').getBoundingClientRect();
    return {
      x: rect.x + ((point.x + 1) * rect.width) / 2,
      y: rect.y + ((1 - point.y) * rect.height) / 2,
    };
  });
  await page.mouse.click(pixel.x, pixel.y);
  await expect
    .poll(() => page.evaluate(() => window.qaRuntime.selected?.userData.cadTextGroup?.entityId))
    .toBe(note.parent);
  await page.mouse.click(pixel.x, pixel.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Explode', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.qaRuntime.selected === null)).toBe(true);
  await page.mouse.click(pixel.x, pixel.y);
  await expect
    .poll(() => page.evaluate(() => window.qaRuntime.selected === window.qaText))
    .toBe(true);
  await expect
    .poll(() =>
      page.evaluate(() => {
        let found = false;
        window.qaRuntime.sceneHelpers.traverse((o) => {
          if (o.userData.highlightSource === window.qaText && o.geometry?.attributes?.instanceStart)
            found = true;
        });
        return found;
      }),
    )
    .toBe(true);
  await page.mouse.move(700, 90);
  await page.screenshot({ path: info.outputPath('prepared-text-selected.png') });
  // Resize the actual precompiled vector row through its visible grip.
  const originalText = await page.evaluate(() => window.qaText.userData.cadText.displayText);
  await page.mouse.click(pixel.x, pixel.y, { button: 'right' });
  await page.getByRole('menuitemcheckbox', { name: 'Resize', exact: true }).click();
  const grip = page.locator('.oda-text-width-grip');
  const gripBox = await grip.boundingBox();
  expect(gripBox).not.toBeNull();
  const width = () =>
    page.evaluate(() => {
      const points = window.qaRuntime.selected.userData.editData.points;
      return Math.abs(points[1].x - points[0].x);
    });
  await page.mouse.click(gripBox.x + gripBox.width / 2, gripBox.y + gripBox.height / 2);
  await expect
    .poll(() => page.evaluate(() => Boolean(window.qaRuntime.selected?.userData.editData?.points)))
    .toBe(true);
  const originalWidth = await width();
  await page.mouse.move(gripBox.x + gripBox.width / 2 + 60, gripBox.y + gripBox.height / 2, {
    steps: 5,
  });
  await page.mouse.click(gripBox.x + gripBox.width / 2 + 60, gripBox.y + gripBox.height / 2);
  await expect.poll(width).toBeGreaterThan(originalWidth);
  expect(await page.evaluate(() => window.qaRuntime.selected.userData.text)).toBe(originalText);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.qaRuntime.selected === null)).toBe(true);
  const linePixel = await page.evaluate(async () => {
    const T = (await window.__cadNativeRuntime)[0];
    let source;
    window.qaRuntime.scene.traverse((o) => {
      if (o.userData.handle === '17A00' && o.geometry && !o.material?.map) source = o;
    });
    window.qaCable = source;
    window.qaRuntime.focusTop(source);
    await new Promise(requestAnimationFrame);
    window.qaRuntime.camera.updateMatrixWorld(true);
    source.updateWorldMatrix(true, false);
    const pos = source.geometry.attributes.position,
      idx = source.geometry.index,
      point = new T.Vector3();
    for (let i = 0; i < 3; i++)
      point.add(new T.Vector3().fromBufferAttribute(pos, idx ? idx.getX(i) : i));
    point
      .multiplyScalar(1 / 3)
      .applyMatrix4(source.matrixWorld)
      .project(window.qaRuntime.camera);
    const rect = document.querySelector('#viewport').getBoundingClientRect();
    return {
      x: rect.x + ((point.x + 1) * rect.width) / 2,
      y: rect.y + ((1 - point.y) * rect.height) / 2,
    };
  });
  await page.mouse.click(linePixel.x, linePixel.y);
  await expect
    .poll(() => page.evaluate(() => window.qaRuntime.selected?.userData.handle))
    .toBe('17A00');
  await expect
    .poll(() =>
      page.evaluate(() => {
        let text = false;
        window.qaRuntime.sceneHelpers.traverse((o) => {
          if (
            o.userData.highlightSource?.userData?.odaDrawingRole === 'text' &&
            o.userData.highlightSource?.userData?.cadEntityId !==
              window.qaCable.userData.cadEntityId
          )
            text = true;
        });
        return text;
      }),
    )
    .toBe(false);
  await page.mouse.move(700, 90);
  await page.screenshot({ path: info.outputPath('prepared-cable-selected.png') });
});
