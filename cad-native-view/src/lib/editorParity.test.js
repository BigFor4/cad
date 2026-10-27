import { describe, it, expect } from 'vitest';
import * as THREE from '../../public/Three/build/three.module.js';
import { GroupDrawingObjectsCommand } from '../../public/Three/js/commands/GroupDrawingObjectsCommand.js';
import { captureSnapshot } from '../../public/cad-native/threejsview.mjs';
import { canExplodeDrawingObject } from '../../public/cad-native/drawing-structure.mjs';
import {
  resolveDrawingFontStyle,
  resolveDrawingFontFamily,
} from '../../public/Three/js/TextFontFamilies.mjs';
import { parseNativeMText } from '../../public/Three/js/DrawingMTextParser.mjs';

function editor() {
  const scene = new THREE.Scene();
  return {
    scene,
    signals: {
      sceneGraphChanged: { active: true, dispatch() {} },
      selectionSetRequested: { dispatch() {} },
    },
    addObject(object, parent = scene, index = parent.children.length) {
      parent.add(object);
      parent.children.splice(parent.children.indexOf(object), 1);
      parent.children.splice(index, 0, object);
    },
    removeObject(object) {
      object.removeFromParent();
    },
  };
}
function matrix(object) {
  object.updateWorldMatrix(true, false);
  return object.matrixWorld.toArray();
}
function near(a, b) {
  a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 7));
}

describe('native workspace parity', () => {
  it('groups mirrored objects under transformed parents and restores them exactly on undo', () => {
    const e = editor(),
      parent = new THREE.Group();
    parent.scale.set(2, 3, 1);
    parent.rotation.y = 0.42;
    e.scene.add(parent);
    const a = new THREE.Group(),
      b = new THREE.Group();
    a.scale.x = -1;
    a.rotation.z = 0.8;
    a.position.set(2, 4, 6);
    parent.add(a);
    e.scene.add(b);
    const before = [matrix(a), matrix(b)],
      command = new GroupDrawingObjectsCommand(e, [a, b]);
    command.execute();
    near(matrix(a), before[0]);
    near(matrix(b), before[1]);
    expect(a.parent).toBe(command.group);
    command.undo();
    near(matrix(a), before[0]);
    expect(a.parent).toBe(parent);
    command.execute();
    near(matrix(a), before[0]);
  });
  it('explodes a moved group at its current location and restores the moved group on undo', () => {
    const e = editor(),
      a = new THREE.Group(),
      b = new THREE.Group();
    e.scene.add(a, b);
    const group = new GroupDrawingObjectsCommand(e, [a, b]);
    group.execute();
    group.group.position.set(10, 20, 30);
    const before = matrix(a),
      explode = new GroupDrawingObjectsCommand(e, [group.group], true);
    explode.execute();
    near(matrix(a), before);
    expect(a.parent).toBe(e.scene);
    explode.undo();
    near(matrix(a), before);
    expect(a.parent).toBe(group.group);
  });
  it('exports mixed formatted text as editable MTEXT rather than tessellated glyph triangles', () => {
    const e = editor(),
      text = new THREE.Group();
    text.add(new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial()));
    text.userData = {
      drawType: 'text',
      textSize: 12,
      authoredTextCapScale: 0.7,
      fontFamily: 'Arial',
      textColor: '#ffffff',
      editData: { points: [new THREE.Vector3(-100, 0, -40), new THREE.Vector3(0, 0, 0)] },
      richText: {
        version: 1,
        paragraphs: [
          {
            align: 'center',
            runs: [
              { text: 'Big ', fontFamily: 'Arial', textSize: 12, color: '#ffffff' },
              {
                text: 'Việt',
                fontFamily: 'Times New Roman',
                textSize: 6,
                color: '#ff0000',
                italic: true,
              },
            ],
          },
        ],
      },
    };
    e.scene.add(text);
    const result = captureSnapshot(e.scene, THREE);
    expect(result.objects).toHaveLength(0);
    expect(result.entities).toHaveLength(1);
    const g = result.entities[0].geometry;
    expect(g.kind).toBe('MTEXT');
    expect(g.height).toBeCloseTo(8.4);
    expect(g.text).toContain('Times New Roman');
    expect(g.text).toContain('\\H0.5x;');
    expect(g.text).toContain('\\U+1EC7');
    text.visible=false;expect(captureSnapshot(e.scene,THREE,{includeHidden:false}).entities).toHaveLength(0);
  });
  it('allows Explode for multiline text and groups, while respecting locked source entities', () => {
    const o = new THREE.Group();
    o.userData = {
      cadText: { geometry: { kind: 'MTEXT' }, textFormat: 'rich' },
      cadTextLayout: { lines: [[{}], [{}]] },
    };
    expect(canExplodeDrawingObject(o)).toBe(true);
    o.userData.layerLocked = true;
    expect(canExplodeDrawingObject(o)).toBe(false);
  });
  it('resolves native TTF filenames, compact names and inline font variants consistently', () => {
    expect(resolveDrawingFontFamily('TimesNewRoman-BoldItalic.ttf')).toBe('Times New Roman');
    expect(resolveDrawingFontStyle('arialbd.ttf').fontWeight).toBe('bold');
    const parsed = parseNativeMText('\\fTimesNewRoman|b0|i1;Hello');
    expect(parsed.doc.paragraphs[0].runs[0]).toMatchObject({
      fontFamily: 'Times New Roman',
      italic: true,
    });
  });
});
