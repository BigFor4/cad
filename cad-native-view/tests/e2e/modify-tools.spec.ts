import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Browser checks for the CAD modify / inquiry commands added in
// public/Three/js/DrawingModifyTools.mjs. The drawing is the ECS text fixture
// with its imported content removed, so every pick hits linework drawn here.

type CadPoint = [number, number];

async function openBlankDrawing(page: Page, locale = 'en') {
  const manifest = JSON.parse(await readFile('tests/fixtures/ecs-text.json', 'utf8'));
  const json = Buffer.from(JSON.stringify(manifest)),
    header = Buffer.alloc(12);
  header.write('CADVIEW1');
  header.writeUInt32LE(json.length, 8);
  const packet = Buffer.concat([header, json, Buffer.alloc(-json.length & 3)]);
  const id = '11111111111111111111111111111111',
    job = '22222222222222222222222222222222';
  await page.addInitScript((code) => {
    localStorage.setItem('cad-native-view.locale', code);
    window.addEventListener('cad-native-runtime-ready', () => {
      window.__cadNativeRuntime.then((modules) => {
        const previous = modules[1].Editor.prototype.addObject;
        modules[1].Editor.prototype.addObject = function (...args) {
          window.qaRuntime = this;
          return previous.apply(this, args);
        };
      });
    });
  }, locale);
  await page.route('**/cad-api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/cad-api', '');
    let data;
    if (path === '/auth/me') data = { id: 'qa', name: 'QA', email: 'qa@example.com', verified: true };
    else if (path === '/healthz') data = { status: 'ok' };
    else if (path === `/v1/drawings/${id}`)
      data = { id, filename: 'modify-tools.dwg', currentJobId: job, status: 'ready', sourceVersionId: id };
    else if (path === `/v1/documents/${id}`)
      data = { sourceVersionId: id, formatForm: 'DWG', sha256: '0'.repeat(64) };
    else if (path.endsWith('/artifacts/report.json')) data = { url: 'http://localhost:5173/qa/report' };
    else if (path.endsWith('/artifacts/view.cadview')) data = { url: 'http://localhost:5173/qa/view' };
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
  await page.routeWebSocket('**/v1/events', (socket) => socket.send(JSON.stringify({ type: 'ready' })));
  await page.route('**/qa/view', (route) =>
    route.fulfill({ body: packet, contentType: 'application/octet-stream' }),
  );
  await page.route('**/qa/report', (route) =>
    route.fulfill({
      json: {
        metrics: { units: { unit: 'drawing-unit' }, layers: [], unsupportedTypes: {}, complete: false },
        issues: [],
        export: {},
        complete: false,
      },
    }),
  );
  await page.goto('/viewer/' + id, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.document-tab')).toContainText('modify-tools.dwg');
  await expect.poll(() => page.evaluate(() => Boolean(window.qaRuntime))).toBe(true);
  // Start from an empty sheet and with object snaps off so clicks land exactly.
  await page.evaluate(() => {
    const editor = window.qaRuntime;
    for (const child of editor.scene.children.slice()) editor.removeObject(child);
    editor.history.clear();
    if (editor.objectSnapMode) editor.objectSnapMode = false;
  });
}

async function command(page: Page, text: string) {
  const input = page.locator('#cad-command');
  await input.fill(text);
  await input.press('Enter');
}

async function drawLine(page: Page, start: CadPoint, end: CadPoint) {
  await command(page, 'LINE');
  await command(page, `${start[0]},${start[1]}`);
  await command(page, `${end[0]},${end[1]}`);
  await command(page, 'ESC');
}

// Fit the view to everything drawn, then convert CAD XY to a screen point.
async function fit(page: Page) {
  await page.evaluate(() => window.qaRuntime.focusTop(window.qaRuntime.scene));
}
async function screen(page: Page, point: CadPoint) {
  return page.evaluate(async ([x, y]) => {
    const T = (await window.__cadNativeRuntime)[0];
    const editor = window.qaRuntime;
    const rect = document.querySelector('.three-host')!.getBoundingClientRect();
    const camera = editor.viewportCamera || editor.camera;
    camera.updateMatrixWorld(true);
    const projected = new T.Vector3(-x, 0, y).project(camera);
    return { x: rect.x + ((projected.x + 1) * rect.width) / 2, y: rect.y + ((1 - projected.y) * rect.height) / 2 };
  }, point);
}
async function click(page: Page, point: CadPoint) {
  const target = await screen(page, point);
  await page.mouse.move(target.x, target.y);
  await page.mouse.click(target.x, target.y);
}

// Drawn linework in CAD XY (editor world is -X, Z).
async function lines(page: Page) {
  return page.evaluate(() => {
    const result: { name: string; points: number[][]; closed: boolean }[] = [];
    window.qaRuntime.scene.traverse((object) => {
      if (!object.isLine || !object.geometry) return;
      object.updateWorldMatrix(true, false);
      const position = object.geometry.getAttribute('position');
      const points: number[][] = [];
      for (let index = 0; index < position.count; index++) {
        const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
        const e = object.matrixWorld.elements;
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        points.push([Math.round(-wx * 1000) / 1000 || 0, Math.round(wz * 1000) / 1000 || 0]);
      }
      result.push({ name: object.name, points, closed: Boolean(object.userData.editData?.closed) });
    });
    return result;
  });
}
const message = (page: Page) => page.locator('.command-message');
const pointMarkers = (page: Page) =>
  page.evaluate(() => {
    let count = 0;
    window.qaRuntime.scene.traverse((object) => {
      if (object.userData.drawType === 'point') count++;
    });
    return count;
  });
const selectLines = (page: Page, filter: (points: number[][]) => boolean) =>
  page.evaluate((source) => {
    const test = new Function('points', `return (${source})(points)`) as (p: number[][]) => boolean;
    const picked = [];
    window.qaRuntime.scene.traverse((object) => {
      if (!object.isLine) return;
      const position = object.geometry.getAttribute('position');
      const points = [];
      for (let i = 0; i < position.count; i++) points.push([-position.getX(i), position.getZ(i)]);
      if (test(points)) picked.push(object);
    });
    window.qaRuntime.selectObjects(picked);
    return picked.length;
  }, filter.toString());

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (error) => console.error('Viewer runtime:', error.message));
});

test('FILLET, CHAMFER, EXTEND and Undo with real clicks', async ({ page }, info) => {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await openBlankDrawing(page);
  await drawLine(page, [0, 0], [100, 0]);
  await drawLine(page, [120, 20], [120, 100]);
  await drawLine(page, [0, -60], [50, -60]);
  await drawLine(page, [100, -90], [100, -30]);
  await fit(page);
  expect(await lines(page)).toHaveLength(4);

  await command(page, 'FILLET 10');
  await expect(message(page)).toContainText('FILLET (radius 10)');
  await click(page, [20, 0]);
  await expect(message(page)).toContainText('select the second line');
  await click(page, [120, 80]);
  await expect(message(page)).toContainText('FILLET: done');
  let drawn = await lines(page);
  expect(drawn).toHaveLength(5);
  const horizontal = drawn.find((line) => line.points.some(([x, y]) => x === 0 && y === 0))!;
  expect(horizontal.points.at(-1)).toEqual([110, 0]);
  const vertical = drawn.find((line) => line.points.some(([x, y]) => x === 120 && y === 100))!;
  expect(vertical.points[0]).toEqual([120, 10]);
  const arc = drawn.find((line) => line.name === 'Fillet arc')!;
  expect(arc.points[0]).toEqual([110, 0]);
  expect(arc.points.at(-1)).toEqual([120, 10]);
  await page.screenshot({ path: info.outputPath('fillet.png') });
  await page.evaluate(() => window.qaRuntime.undo());
  expect(await lines(page)).toHaveLength(4);
  await page.evaluate(() => window.qaRuntime.redo());
  expect(await lines(page)).toHaveLength(5);

  await command(page, 'ESC');
  await command(page, 'EXTEND');
  await expect(message(page)).toContainText('EXTEND: click near the end');
  await click(page, [45, -60]);
  await expect(message(page)).toContainText('EXTEND: extended by 50');
  drawn = await lines(page);
  expect(drawn.find((line) => line.points[0][0] === 0 && line.points[0][1] === -60)!.points.at(-1)).toEqual([100, -60]);

  await command(page, 'ESC');
  await drawLine(page, [0, -150], [80, -150]);
  await drawLine(page, [90, -140], [90, -100]);
  await fit(page);
  await command(page, 'CHA');
  await command(page, '5,8');
  await expect(message(page)).toContainText('CHAMFER (distances 5, 8)');
  await click(page, [20, -150]);
  await click(page, [90, -110]);
  await expect(message(page)).toContainText('CHAMFER: done');
  drawn = await lines(page);
  const bevel = drawn.find((line) => line.name === 'Chamfer')!;
  expect(bevel.points).toEqual([
    [85, -150],
    [90, -142],
  ]);
  await page.screenshot({ path: info.outputPath('chamfer-extend.png') });
  expect(failures).toEqual([]);
});

test('BREAK, BREAKATPOINT, LENGTHEN, JOIN and DIVIDE', async ({ page }) => {
  await openBlankDrawing(page);
  await drawLine(page, [0, 0], [100, 0]);
  await drawLine(page, [0, -40], [100, -40]);
  await drawLine(page, [0, -80], [60, -80]);
  await fit(page);

  // First break point by click, second one typed at the command line.
  await command(page, 'BR');
  await click(page, [30, 0]);
  await expect(message(page)).toContainText('second break point');
  await command(page, '60,0');
  await expect(message(page)).toContainText('BREAK: done');
  let drawn = await lines(page);
  const pieces = drawn.filter((line) => line.points.every(([, y]) => y === 0)).map((line) => line.points);
  expect(pieces).toHaveLength(2);
  expect(pieces[0][0]).toEqual([0, 0]);
  expect(pieces[0][1][0]).toBeCloseTo(30, 0);
  expect(pieces[1]).toEqual([
    [60, 0],
    [100, 0],
  ]);

  await command(page, 'ESC');
  await command(page, 'BREAKATPOINT');
  await click(page, [25, -40]);
  await expect(message(page)).toContainText('split into 2 part(s)');

  await command(page, 'ESC');
  await command(page, 'LENGTHEN -20');
  await expect(message(page)).toContainText('LENGTHEN (-20)');
  await click(page, [55, -80]);
  await expect(message(page)).toContainText('new length 40');
  drawn = await lines(page);
  expect(drawn.find((line) => line.points[0][1] === -80)!.points.at(-1)).toEqual([40, -80]);

  // JOIN the two halves split at (25,-40) back into one polyline.
  await command(page, 'ESC');
  expect(await selectLines(page, (points) => points.every(([, y]) => y === -40))).toBe(2);
  await command(page, 'J');
  await expect(message(page)).toContainText('JOIN: 2 object(s) joined into 1 polyline(s)');
  drawn = await lines(page);
  const joined = drawn.filter((line) => line.points.every(([, y]) => y === -40));
  expect(joined).toHaveLength(1);
  expect(joined[0].points).toHaveLength(3);
  expect(joined[0].points[0]).toEqual([0, -40]);
  expect(joined[0].points[1][0]).toBeCloseTo(25, 0);
  expect(joined[0].points[2]).toEqual([100, -40]);

  expect(await selectLines(page, (points) => points.every(([, y]) => y === -40))).toBe(1);
  await command(page, 'DIVIDE');
  await expect(message(page)).toContainText('type DIVIDE and the number');
  await command(page, '4');
  await expect(message(page)).toContainText('DIVIDE: placed 3 point marker(s)');
  expect(await pointMarkers(page)).toBe(3);
  await page.evaluate(() => window.qaRuntime.undo());
  expect(await pointMarkers(page)).toBe(0);
});

test('regular polygon, polar and rectangular arrays, ANGLE and ID', async ({ page }, info) => {
  await openBlankDrawing(page);
  await drawLine(page, [0, 0], [100, 0]);
  await drawLine(page, [0, 0], [0, 100]);
  await drawLine(page, [-100, -100], [100, 100]);
  await fit(page);

  await command(page, 'ANG');
  await click(page, [70, 0]);
  await click(page, [0, 70]);
  await expect(message(page)).toContainText('ANGLE: 90° (supplement 90°)');

  await command(page, 'ESC');
  await command(page, 'ID');
  await click(page, [50, 30]);
  await expect(message(page)).toHaveText(/ID: X = 5\d(\.\d+)?\s+Y = [23]\d/);
  await command(page, '12.5,-7');
  await expect(message(page)).toHaveText('ID: X = 12.5  Y = -7');

  await command(page, 'ESC');
  await command(page, 'NGON 6');
  await expect(message(page)).toContainText('POLYGON 6 sides (inscribed)');
  await page.mouse.move(10, 10);
  await command(page, '-50,50');
  await expect(message(page)).toContainText('click the radius point');
  // Live preview follows the cursor before the radius is picked.
  const radius = await screen(page, [-20, 50]);
  await page.mouse.move(radius.x, radius.y);
  await expect
    .poll(() => page.evaluate(() => Boolean(window.qaRuntime.sceneHelpers.getObjectByName('Drawing preview'))))
    .toBe(true);
  await command(page, '@30,0');
  const hexagon = (await lines(page)).find((line) => line.name === 'Polygon')!;
  expect(hexagon.closed).toBe(true);
  expect(hexagon.points).toHaveLength(7);
  for (const [x, y] of hexagon.points.slice(0, 6)) expect(Math.hypot(x + 50, y - 50)).toBeCloseTo(30, 2);
  expect(hexagon.points[0]).toEqual([-20, 50]);

  await command(page, 'ESC');
  expect(await selectLines(page, (points) => points.length === 2 && points[1][0] === 100 && points[1][1] === 0)).toBe(1);
  await command(page, 'ARRAYPOLAR 4');
  await expect(message(page)).toContainText('ARRAYPOLAR (4 items, 360°): click the center point');
  await command(page, '0,0');
  await expect(message(page)).toContainText('ARRAYPOLAR: created 3 object(s)');
  const ends = (await lines(page)).filter((line) => line.points.length === 2).map((line) => line.points[1]);
  for (const target of [
    [0, 100],
    [-100, 0],
    [0, -100],
  ])
    expect(ends.some(([x, y]) => Math.abs(x - target[0]) < 1e-3 && Math.abs(y - target[1]) < 1e-3), String(target)).toBe(true);

  expect(await selectLines(page, (points) => points.length === 2 && points[0][0] === -100 && points[1][0] === 100)).toBe(1);
  await command(page, 'ARRAYRECT 2,3,10,20');
  await expect(message(page)).toContainText('ARRAYRECT: created 5 object(s)');
  await fit(page);
  await page.screenshot({ path: info.outputPath('arrays-polygon.png') });
});

test('Modify submenu runs the tools and prompts follow the interface language', async ({ page }, info) => {
  await openBlankDrawing(page, 'vi');
  await page.locator('.draw-tools-trigger').click();
  const menu = page.getByRole('menu', { name: 'Công cụ vẽ' });
  await menu.getByRole('menuitem', { name: 'Sửa đổi' }).click();
  const submenu = page.getByRole('menu', { name: 'Sửa đổi' });
  for (const label of ['Kéo dài', 'Bo góc', 'Vát góc', 'Ngắt đoạn', 'Nối', 'Mảng tròn', 'Chia đều', 'Đo góc', 'Tọa độ điểm'])
    await expect(submenu.getByRole('menuitem', { name: label })).toBeVisible();
  await page.screenshot({ path: info.outputPath('modify-menu-vi.png') });
  await submenu.getByRole('menuitem', { name: 'Bo góc' }).click();
  await expect(message(page)).toContainText('FILLET (bán kính 0): chọn đường thứ nhất');
  await expect(page.locator('.draw-tools-trigger')).toBeVisible();
  await command(page, '7.5');
  await expect(message(page)).toContainText('bán kính 7.5');
  await page.keyboard.press('Escape');
  await page.locator('.draw-tools-trigger').click();
  await expect(page.getByRole('menuitem', { name: 'Đa giác đều' })).toBeVisible();
});
