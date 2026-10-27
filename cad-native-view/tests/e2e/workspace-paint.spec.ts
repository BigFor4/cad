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
  await page.getByLabel('Drawing color', { exact: true }).fill('#3366ff');
  await page.getByRole('button', { name: 'Paint / solid fill', exact: true }).click();
  await page.mouse.move(pixels.center.x, pixels.center.y);
  await expect(page.locator('.cad-paint-cursor')).toBeVisible();
  await page.mouse.click(pixels.center.x, pixels.center.y);
  await expect.poll(fills).toBe(1);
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
});
