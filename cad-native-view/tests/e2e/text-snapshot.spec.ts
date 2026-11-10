import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ trace: 'off', screenshot: 'off' });

test('real ECS text snapshot preserves its frame when the editor recenters meshes', async ({
  page,
}) => {
  const manifest = JSON.parse(await readFile('tests/fixtures/ecs-text.json', 'utf8'));
  await page.goto('/login');
  const result = await page.evaluate(async (source) => {
    const THREE = await import('/Three/build/three.module.js');
    const bridge = await import('/cad-native/threejsview.mjs');
    const root = bridge.createView({ manifest: source, values: () => [] }, THREE);
    const before = bridge.captureSnapshot(root, THREE).entities;
    root.traverse((object) => {
      if (!object.userData.cadText) return;
      object.geometry.computeBoundingBox();
      const center = object.geometry.boundingBox.getCenter(new THREE.Vector3());
      object.geometry.translate(-center.x, -center.y, -center.z);
      object.updateMatrix();
      object.matrix.multiply(new THREE.Matrix4().makeTranslation(center.x, center.y, center.z));
      object.matrix.decompose(object.position, object.quaternion, object.scale);
    });
    root.updateMatrixWorld(true);
    const after = bridge.captureSnapshot(root, THREE).entities;
    return after.map((entity, i) => ({
      id: entity.id,
      alignment: entity.geometry.alignmentPoint,
      before: before[i].geometry.alignmentPoint,
      delta: Math.max(...entity.matrix.map((v, k) => Math.abs(v - before[i].matrix[k]))),
    }));
  }, manifest);
  expect(result).toHaveLength(3);
  for (const item of result) {
    // The exported text keeps its own frame: re-centring render geometry must not move it.
    expect(item.alignment).toEqual(item.before);
    expect(item.delta).toBeLessThan(0.002);
  }
});
