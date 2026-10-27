import { expect, test } from '@playwright/test';
test.use({ trace: 'off', screenshot: 'off' });
const fileId = '11111111111111111111111111111111',
  sourceId = '33333333333333333333333333333333',
  jobId = '22222222222222222222222222222222';
async function auth(page) {
  await page.addInitScript(() => localStorage.setItem('cad-native-view.locale', 'en'));
}
test('reload reconnects one canonical conversion and never rebuilds an active job', async ({
  page,
}, info) => {
  await auth(page);
  let calls = 0,
    ready = false,
    socket;
  const job = () => ({
    id: jobId,
    status: ready ? 'succeeded' : 'running',
    generation: 3,
    revision: ready ? 5 : 4,
    progress: { phase: 'decoding', stage: 'entities', completed: 30, total: 100 },
    artifacts: [],
  });
  await page.routeWebSocket('**/v1/events', (ws) => {
    socket = ws;
    ws.send(JSON.stringify({ type: 'ready' }));
  });
  await page.route('**/cad-api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/cad-api', '');
    let data;
    if (path === '/auth/me')
      data = { id: 'qa', name: 'QA', email: 'qa@example.com', verified: true };
    else if (path === '/v1/drawings')
      data = {
        items: [
          {
            id: fileId,
            sourceVersionId: sourceId,
            filename: 'pending-conversion.dwg',
            formatForm: 'DWG',
            status: ready ? 'ready' : 'converting',
            bytes: 1000,
            currentJobId: jobId,
            createdAt: '2026-10-27T00:00:00Z',
          },
        ],
        total: 1,
        pageSize: 20,
      };
    else if (path === `/v1/drawings/${sourceId}/conversions`) {
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toEqual({ force: false });
      calls++;
      data = job();
    } else if (path === `/v1/jobs/${jobId}`) data = job();
    else {
      expect(path.endsWith('/rebuild')).toBe(false);
      data = { items: [], total: 0 };
    }
    await route.fulfill({ json: data });
  });
  await page.goto('/files');
  await expect.poll(() => calls).toBe(1);
  const row = () => page.getByRole('row').filter({ hasText: 'pending-conversion.dwg' });
  await expect(row().locator('.row-transfer')).toBeVisible();
  await page.reload();
  await expect.poll(() => calls).toBe(2);
  await expect(row().locator('.row-transfer')).toBeVisible();
  ready = true;
  socket.send(
    JSON.stringify({ type: 'job.updated', jobId, status: 'succeeded', generation: 3, revision: 5 }),
  );
  await expect(row().getByText('Ready', { exact: true })).toBeVisible();
  await expect(row().locator('.row-transfer')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('conversion-reconnected-row.png') });
  await page.reload();
  await expect(row().getByText('Ready', { exact: true })).toBeVisible();
  expect(calls).toBe(2);
});
test('upload byte percentage belongs to its drawing row', async ({ page }, info) => {
  await auth(page);
  let completed = 0;
  await page.addInitScript(() => {
    class UploadXHR {
      status = 200;
      withCredentials = false;
      upload = { onprogress: null };
      onload = null;
      onerror = null;
      onabort = null;
      open() {}
      send(file) {
        setTimeout(
          () =>
            this.upload.onprogress?.({
              loaded: file.size / 2,
              total: file.size,
              lengthComputable: true,
            }),
          50,
        );
      }
      abort() {
        this.onabort?.();
      }
    }
    window.XMLHttpRequest = UploadXHR;
  });
  await page.routeWebSocket('**/v1/events', (ws) => ws.send(JSON.stringify({ type: 'ready' })));
  await page.route('**/cad-api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/cad-api', '');
    let data;
    if (path === '/auth/me')
      data = { id: 'qa', name: 'QA', email: 'qa@example.com', verified: true };
    else if (path === '/v1/drawings')
      data = {
        items: [
          {
            id: fileId,
            filename: 'already-ready.dwg',
            formatForm: 'DWG',
            status: 'ready',
            bytes: 1000,
            createdAt: '2026-10-27T00:00:00Z',
          },
        ],
        total: 1,
        pageSize: 20,
      };
    else if (path === '/v1/drawings/uploads')
      data = {
        drawing: { id: sourceId, fileId: sourceId },
        uploadUrl: 'http://127.0.0.1:5174/qa/upload',
      };
    else if (path.endsWith('/complete-upload')) {
      completed++;
      data = {};
    } else data = { items: [], total: 0 };
    await route.fulfill({ json: data });
  });
  await page.goto('/files');
  await expect(page.getByRole('button', { name: 'already-ready.dwg', exact: true })).toBeVisible();
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'upload-progress.dwg',
      mimeType: 'application/octet-stream',
      buffer: Buffer.alloc(2048),
    });
  const row = page.getByRole('row').filter({ hasText: 'upload-progress.dwg' });
  await expect(row.locator('.row-transfer')).toContainText('50%');
  await expect(row.locator('progress')).toHaveAttribute('value', '50');
  await expect(
    page.getByRole('row').filter({ hasText: 'already-ready.dwg' }).locator('progress'),
  ).toHaveCount(0);
  await expect(page.locator('.portal-success')).toHaveCount(0);
  expect(completed).toBe(0);
  await page.screenshot({ path: info.outputPath('upload-progress-in-row.png') });
});
