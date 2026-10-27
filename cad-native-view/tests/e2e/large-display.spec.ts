import { test, expect } from '@playwright/test';
import { gzipSync } from 'node:zlib';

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
