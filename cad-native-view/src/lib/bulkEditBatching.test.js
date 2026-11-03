import { describe, it, expect } from 'vitest';
import * as THREE from '../../public/Three/build/three.module.js';
import { clearChildren, insertChildren, removeChildren } from '../../public/Three/js/DrawingSceneBatch.mjs';
import { RemoveObjectsCommand } from '../../public/Three/js/commands/RemoveObjectsCommand.js';
import { AddMultipleObjectsCommand } from '../../public/Three/js/commands/AddMultipleObjectsCommand.js';
import { MultiCmdsCommand } from '../../public/Three/js/commands/MultiCmdsCommand.js';
import { SetOdaObjectColorCommand } from '../../public/Three/js/commands/SetOdaObjectColorCommand.js';
import { SetValueCommand } from '../../public/Three/js/commands/SetValueCommand.js';
import { createTransformSession } from '../../public/Three/js/DrawingTransformSession.mjs';
import { createDrawingMovePreview } from '../../public/Three/js/DrawingMovePreview.mjs';
import { createDrawingSelectionBatch } from '../../public/Three/js/DrawingSelectionBatch.mjs';
import { LineSegmentsGeometry } from '../../public/Three/examples/jsm/lines/LineSegmentsGeometry.js';
import { Wireframe } from '../../public/Three/examples/jsm/lines/Wireframe.js';
import { LineMaterial } from '../../public/Three/examples/jsm/lines/LineMaterial.js';

// The legacy Editor touches browser globals at import/construction time.
globalThis.window ??= globalThis;
globalThis.localStorage ??= {};
globalThis.document ??= { createElement: () => ({ dispatchEvent() {} }) };
const { Editor } = await import('../../public/Three/js/Editor.js');

const line = (x = 0) => {
  const object = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0, 0), new THREE.Vector3(x + 1, 0, 0), new THREE.Vector3(x + 1, 0, 1)]),
    new THREE.LineBasicMaterial({ color: 0xff0000 }),
  );
  object.name = `line-${x}`;
  return object;
};

function parentWith(count) {
  const parent = new THREE.Group();
  const children = Array.from({ length: count }, (_, i) => line(i));
  parent.add(...children);
  return { parent, children };
}

describe('DrawingSceneBatch', () => {
  it('removes children in one pass with three.js parent and event semantics', () => {
    const { parent, children } = parentWith(6);
    const events = [];
    parent.addEventListener('childremoved', (event) => events.push(['childremoved', event.child.name]));
    children[1].addEventListener('removed', () => events.push(['removed', children[1].name]));
    const removed = removeChildren(parent, [children[4], children[1], new THREE.Object3D()]);
    expect(removed.map((entry) => [entry.object.name, entry.index])).toEqual([['line-1', 1], ['line-4', 4]]);
    expect(parent.children.map((child) => child.name)).toEqual(['line-0', 'line-2', 'line-3', 'line-5']);
    expect(children[1].parent).toBe(null);
    expect(events).toContainEqual(['removed', 'line-1']);
    expect(events.filter(([type]) => type === 'childremoved')).toHaveLength(2);
  });

  it('restores the exact original order, including entries passed out of order', () => {
    const { parent, children } = parentWith(8);
    const original = parent.children.map((child) => child.name);
    const removed = removeChildren(parent, [children[0], children[3], children[4], children[7]]);
    insertChildren(parent, removed.slice().reverse());
    expect(parent.children.map((child) => child.name)).toEqual(original);
    for (const child of children) expect(child.parent).toBe(parent);
  });

  it('clears long child lists in order', () => {
    const { parent, children } = parentWith(5);
    expect(clearChildren(parent)).toEqual(children);
    expect(parent.children).toEqual([]);
  });
});

describe('bulk erase command', () => {
  it('erases thousands of siblings as one history step and undo restores order and signals', () => {
    const editor = new Editor();
    const root = new THREE.Group();
    editor.addObject(root);
    const lines = Array.from({ length: 3000 }, (_, i) => line(i));
    root.add(...lines);
    const before = root.children.slice();
    const removed = [];
    const added = [];
    let graphChanges = 0;
    editor.signals.objectRemoved.add((object) => removed.push(object));
    editor.signals.objectAdded.add((object) => added.push(object));
    editor.signals.sceneGraphChanged.add(() => graphChanges++);
    const erase = lines.filter((_, i) => i % 3 !== 1);
    editor.execute(new RemoveObjectsCommand(editor, erase));
    expect(root.children).toHaveLength(1000);
    expect(removed).toHaveLength(2000);
    expect(graphChanges).toBe(1);
    expect(editor.history.undos).toHaveLength(1);
    editor.undo();
    expect(root.children).toEqual(before);
    expect(added).toHaveLength(2000);
    expect(editor.selected).toBe(erase[0]);
    editor.redo();
    expect(root.children).toHaveLength(1000);
    editor.undo();
    expect(root.children).toEqual(before);
  });

  it('undoing a bulk copy removes the copies in one pass', () => {
    const editor = new Editor();
    const copies = Array.from({ length: 500 }, (_, i) => line(i));
    const existing = editor.scene.children.length;
    editor.execute(new AddMultipleObjectsCommand(editor, copies));
    expect(editor.scene.children).toHaveLength(existing + 500);
    editor.undo();
    expect(editor.scene.children).toHaveLength(existing);
    for (const copy of copies) expect(copy.parent).toBe(null);
  });
});

describe('snap-neutral appearance edits', () => {
  it('marks recolor commands and recolor-only batches as snap neutral', () => {
    const editor = new Editor();
    const objects = [line(0), line(1)];
    objects.forEach((object) => editor.addObject(object));
    const seen = [];
    editor.signals.objectChanged.add((object, command) => seen.push(command?.snapNeutral));
    const graph = [];
    editor.signals.sceneGraphChanged.add((change) => graph.push(change?.snapNeutral));
    editor.execute(new MultiCmdsCommand(editor, objects.map((object) => new SetOdaObjectColorCommand(editor, object, '#00ff00'))));
    expect(seen).toEqual([true, true]);
    expect(graph).toEqual([true]);
    expect(objects[0].material.color.getHexString()).toBe('00ff00');
    const mixed = new MultiCmdsCommand(editor, [new SetOdaObjectColorCommand(editor, objects[0], '#0000ff'), new SetValueCommand(editor, objects[0], 'name', 'x')]);
    expect(mixed.snapNeutral).toBe(false);
  });
});

describe('transform session roots', () => {
  it('drops selected descendants of selected ancestors and previews in world space', () => {
    const parent = new THREE.Group();
    parent.position.set(5, 0, 0);
    const child = line(0);
    parent.add(child);
    const other = line(2);
    const scene = new THREE.Scene();
    scene.add(parent, other);
    const session = createTransformSession({ mode: 'move', targets: [child, parent, other, other] });
    expect(session.targets).toEqual([parent, other]);
    session.setBasePoint(new THREE.Vector3());
    expect(session.preview({ target: new THREE.Vector3(1, 0, 2) })).toBe(true);
    expect(parent.position.toArray()).toEqual([6, 0, 2]);
    expect(other.position.toArray()).toEqual([1, 0, 2]);
    session.cancel();
    expect(parent.position.toArray()).toEqual([5, 0, 0]);
  });
});

describe('bulk move preview', () => {
  function sources(count) {
    const scene = new THREE.Scene();
    const helpers = new THREE.Scene();
    const objects = Array.from({ length: count }, (_, i) => {
      const object = line(i);
      object.position.set(0, 0, i);
      scene.add(object);
      return object;
    });
    return { scene, helpers, objects };
  }
  const worldPoints = (root) => {
    root.updateMatrixWorld(true);
    const points = [];
    root.traverse((object) => {
      const position = object.geometry?.getAttribute('position');
      if (!position || object.name === 'Move displacement') return;
      const index = object.geometry.index;
      const count = index ? index.count : position.count;
      for (let i = 0; i < count; i++)
        points.push(new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(object.matrixWorld).toArray().map((v) => Math.round(v * 1e6) / 1e6).join(','));
    });
    return new Set(points);
  };
  it('merges plain sources above the threshold into one draw with the same world geometry', () => {
    const { helpers, objects } = sources(20);
    const base = new THREE.Vector3();
    const separate = createDrawingMovePreview(objects, helpers, base, () => 1, { mergeThreshold: 1000 });
    separate.update(new THREE.Vector3(3, 0, 0));
    const expected = worldPoints(separate.root);
    const separateDraws = separate.root.children[0].children.length;
    separate.dispose();
    const merged = createDrawingMovePreview(objects, helpers, base, () => 1, { mergeThreshold: 4 });
    merged.update(new THREE.Vector3(3, 0, 0));
    expect(separateDraws).toBe(20);
    expect(merged.root.children[0].children).toHaveLength(1);
    expect(worldPoints(merged.root)).toEqual(expected);
    const ghost = merged.root.children[0].children[0];
    expect(ghost.material.color.getHex()).toBe(0x00d5ff);
    expect(ghost.material.depthTest).toBe(false);
    merged.dispose();
    expect(helpers.children).toHaveLength(0);
  });
});

describe('selection outline batch', () => {
  it('follows source transforms through parent chains', () => {
    const scene = new THREE.Scene();
    const group = new THREE.Group();
    scene.add(group);
    const material = new LineMaterial();
    const overlays = Array.from({ length: 3 }, (_, i) => {
      const source = line(i);
      group.add(source);
      const overlay = new Wireframe(new LineSegmentsGeometry().setPositions([0, 0, 0, 1, 0, 0]), material);
      overlay.userData.highlightSource = source;
      return overlay;
    });
    const batch = createDrawingSelectionBatch(overlays, material);
    const start = () => batch.geometry.attributes.instanceStart.data.array.slice(0, 3);
    expect(Array.from(start())).toEqual([0, 0, 0]);
    group.position.set(10, 0, 0);
    batch.odaSyncSelectionBatch();
    expect(Array.from(start())).toEqual([10, 0, 0]);
  });
});
