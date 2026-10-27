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
    } else if (path === `/v1/drawings/${id}`)
      data = {
        id,
        filename: 'vinmec-equipment-fixture.dwg',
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
  await expect(page.locator('.document-tab')).toContainText('vinmec-equipment-fixture.dwg');
}


test('actual Vinmec equipment table displays generated borders and Vietnamese text',async({page},info)=>{
 const output=info.outputPath('vinmec-table.cadview');
 execFileSync(process.env.CAD_TEST_PYTHON||'python',['-X','utf8','-c',"import sys;from tests.test_table_display import native_scene;from cad_native.view import write_view;s,_,_=native_scene();s['entities']=[e for e in s['entities'] if e['instancePath']==['B52C211']];write_view(s,sys.argv[1],compressed=True,static_snaps=False)",output],{cwd:resolve('../cad-native-converter')});
 await openTextFixture(page,await readFile(output));
 await expect.poll(()=>page.evaluate(()=>{let n=0;window.qaRuntime.scene.traverse(o=>{if(o.userData.text?.includes('DANH MỤC THIẾT BỊ'))n++});return n})).toBeGreaterThan(0);
 await page.evaluate(()=>{const e=window.qaRuntime;e.camera.zoom*=2.5;e.camera.updateProjectionMatrix();e.signals.cameraChanged.dispatch(e.camera)});
 await page.mouse.move(1400,980);await page.screenshot({path:info.outputPath('vinmec-equipment-restored.png')});
 const content=await page.evaluate(()=>{const rows=[];window.qaRuntime.scene.traverse(o=>{if(o.userData.text)rows.push(o.userData.text)});return rows.slice(0,200)});
 expect(content.some(t=>t.includes('Khoang liên lạc 3-4'))).toBe(true);expect(content.some(t=>t.includes('Schneider'))).toBe(true);expect(content.some(t=>t.includes('MÔ TẢ'))).toBe(true);
});
