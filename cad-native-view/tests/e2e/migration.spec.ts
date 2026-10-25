import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const fixture = path.resolve('tests/fixtures/migration-smoke.dxf');
const corrupt = path.resolve('tests/fixtures/corrupt.dxf');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cad-native-view.locale', 'vi'));
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const headers = { 'X-CAD-Request': '1' };
  const registered = await page.request.post('/cad-api/auth/register', {
    headers,
    data: { name: 'CAD E2E', email, password: 'test-password-123' },
  });
  expect(registered.status()).toBe(201);
  const loggedIn = await page.request.post('/cad-api/auth/login', {
    headers,
    data: { email, password: 'test-password-123' },
  });
  expect(loggedIn.status()).toBe(200);
});

interface ViewPacket {
  coordinates: { origin: number[] };
  scene: {
    entities: {
      handle?: string;
      matrix: number[];
      geometry: { kind: string; start?: number[]; end?: number[] };
    }[];
  };
  objects: { positions: { offset: number; type: string; length: number } }[];
}

function readViewPacket(buffer: Buffer) {
  expect(buffer.subarray(0, 8).toString()).toBe('CADVIEW1');
  const length = buffer.readUInt32LE(8);
  const payload = 12 + Math.ceil(length / 4) * 4;
  const manifest = JSON.parse(buffer.subarray(12, 12 + length).toString()) as ViewPacket;
  const points = manifest.objects.flatMap((object) =>
    Array.from({ length: object.positions.length / 3 }, (_, index) =>
      [0, 1, 2].map((axis) => {
        const stride = object.positions.type === 'Float64Array' ? 8 : 4;
        const offset = payload + object.positions.offset + (index * 3 + axis) * stride;
        const value = stride === 8 ? buffer.readDoubleLE(offset) : buffer.readFloatLE(offset);
        return value + manifest.coordinates.origin[axis];
      }),
    ),
  );
  return { manifest, points };
}

async function command(page: Page, value: string) {
  const input = page.getByRole('textbox', { name: 'Lệnh CAD', exact: true });
  await input.fill(value);
  await input.press('Enter');
}

async function openDrawing(page: Page, source = fixture) {
  await expect(page.getByRole('button', { name: /Mở bản vẽ/ }).first()).toBeEnabled();
  await page.getByLabel('Chọn bản vẽ', { exact: true }).setInputFiles(source);
}

async function expectReady(page: Page) {
  await expect(page.getByText('migration-smoke.dxf', { exact: true }).first()).toBeVisible();
  if (!(await page.getByRole('button', { name: 'Ẩn layer WALLS', exact: true }).isVisible()))
    await page.getByRole('button', { name: 'Bảng layers', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ẩn layer WALLS', exact: true })).toBeVisible();
  await expect(page.getByTitle('Zoom toàn bản vẽ', { exact: true })).toBeEnabled();
  await expect(page.locator('canvas').first()).toBeVisible();
}

test('opens local DXF through converter, preserves layers and exports with a fidelity report', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const externalRequests: string[] = [];
  const existingIconAssets = new Set([
    'https://unpkg.com/@phosphor-icons/web@2.0.3/src/regular/style.css',
    'https://unpkg.com/@phosphor-icons/web@2.0.3/src/regular/Phosphor.woff2',
  ]);
  page.on('request', (request) => {
    if (
      /https?:/.test(request.url()) &&
      new URL(request.url()).hostname !== '127.0.0.1' &&
      !existingIconAssets.has(request.url())
    ) {
      externalRequests.push(request.url());
    }
  });

  await page.goto('/viewer');
  await expect(page.getByRole('button', { name: /Mở bản vẽ/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Mở bản vẽ/ }).first()).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('welcome.png'), fullPage: true });
  await openDrawing(page);
  await expectReady(page);
  await expect(page.getByText('EMPTY', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ẩn layer EMPTY', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hiện layer EMPTY', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hiện layer EMPTY', exact: true }).click();
  await page.getByRole('button', { name: 'Ẩn layer WALLS', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Hiện layer WALLS', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Hiện layer WALLS', exact: true }).click();
  await page.getByTitle('Zoom toàn bản vẽ', { exact: true }).click();
  await command(page, 'LINE');
  await command(page, '#120,20');
  await command(page, '#140,40');
  await command(page, '');
  await command(page, 'SELECT');
  await expect(page.getByRole('button', { name: 'Hoàn tác', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Làm lại', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Làm lại', exact: true }).click();
  await command(page, 'FIT');
  await page.screenshot({ path: testInfo.outputPath('desktop.png'), fullPage: true });

  await page.getByRole('button', { name: 'Xuất bản vẽ', exact: true }).click();
  await page.getByLabel('Định dạng xuất', { exact: true }).selectOption('SVG');
  const outputEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Chuyển đổi và tải xuống', exact: true }).click();
  const output = await outputEvent;
  expect(output.suggestedFilename()).toMatch(/\.svg$/i);
  const outputPath = await output.path();
  expect(outputPath).not.toBeNull();
  expect(await readFile(outputPath!, 'utf8')).toContain('<svg');

  const reportEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tải báo cáo', exact: true }).click();
  const reportDownload = await reportEvent;
  const reportPath = await reportDownload.path();
  expect(reportPath).not.toBeNull();
  const report = JSON.parse(await readFile(reportPath!, 'utf8')) as { complete: boolean };
  expect(report.complete).toBe(false);

  await page.getByLabel('Định dạng xuất', { exact: true }).selectOption('THREEJSVIEW');
  const packetEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Chuyển đổi và tải xuống', exact: true }).click();
  const packetDownload = await packetEvent;
  expect(packetDownload.suggestedFilename()).toMatch(/\.cadview$/i);
  const packetPath = await packetDownload.path();
  expect(packetPath).not.toBeNull();
  const { manifest, points } = readViewPacket(await readFile(packetPath!));
  const original = manifest.scene.entities.find((entity) => entity.handle === '10');
  expect(original?.geometry.start).toEqual([0, 0, 0]);
  expect(original?.geometry.end).toEqual([100, 0, 0]);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  expect(original?.matrix).toHaveLength(16);
  original?.matrix.forEach((value, index) => expect(value).toBeCloseTo(identity[index], 10));
  for (const expected of [
    [120, 20, 0],
    [140, 40, 0],
  ]) {
    expect(
      points.some((point) =>
        point.every((value, index) => Math.abs(value - expected[index]) < 1e-5),
      ),
    ).toBe(true);
  }
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: testInfo.outputPath('laptop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

test('reports malformed input and recovers by opening a valid drawing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/viewer');
  await openDrawing(page, corrupt);
  await expect(page.getByRole('alert').first()).toBeVisible();
  await openDrawing(page);
  await expectReady(page);
  expect(errors).toEqual([]);
});
