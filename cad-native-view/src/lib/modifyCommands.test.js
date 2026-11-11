import { describe, expect, it } from 'vitest';
import {
  DRAWING_COMMAND_GUIDE,
  resolveCommand,
} from '../../public/Three/js/DrawingCommandRegistry.mjs';
import {
  createModifyTools,
  divideSelection,
  joinSelection,
  rectangularArraySelection,
} from '../../public/Three/js/DrawingModifyTools.mjs';
import { drawingToolTranslations } from '../i18n/drawingTools';

const NEW_COMMANDS = [
  'EXTEND',
  'FILLET',
  'CHAMFER',
  'BREAK',
  'BREAKATPOINT',
  'JOIN',
  'LENGTHEN',
  'ARRAYRECT',
  'ARRAYPOLAR',
  'DIVIDE',
  'NGON',
  'ANGLE',
  'ID',
];

const p = (x, z) => ({ x, z });

function fakeApi(overrides = {}) {
  const calls = { prompts: [], replace: [], finish: 0, polylines: [], points: [], arrays: [] };
  const api = {
    prompt: (text) => calls.prompts.push(text),
    point: (event) => event.point ?? null,
    cursor: (event) => event.cursor ?? event.point ?? null,
    pick: (event) => event.pick ?? null,
    pathOf: (object) => object.item ?? null,
    boundaries: () => [[p(10, -5), p(10, 5)]],
    replace: (edits, additions = []) => {
      calls.replace.push({ edits, additions });
      return true;
    },
    highlight: () => {},
    previewPaths: () => {},
    clearPreview: () => {},
    selection: () => [],
    finish: () => calls.finish++,
    toCad: (point) => ({ x: -point.x, y: point.z }),
    addPolylines: (items) => calls.polylines.push(...items),
    addPoints: (points) => calls.points.push(...points),
    arrayPolar: (targets, center, angles) => {
      calls.arrays.push({ targets, center, angles });
      return targets.length * angles.length;
    },
    arrayRect: (targets, offsets) => targets.length * offsets.length,
    ...overrides,
  };
  return { api, calls };
}

const line = (object, ...points) => ({ object, path: points, closed: false, pair: null });

describe('modify command registry', () => {
  it('resolves the new commands and their aliases', () => {
    const aliases = {
      EX: 'EXTEND',
      F: 'FILLET',
      CHA: 'CHAMFER',
      BR: 'BREAK',
      J: 'JOIN',
      DIV: 'DIVIDE',
      ANG: 'ANGLE',
      'FILLET 5': 'FILLET',
      'ARRAYPOLAR 6,180': 'ARRAYPOLAR',
    };
    for (const [alias, command] of Object.entries(aliases))
      expect(resolveCommand(alias)?.command).toBe(command);
    for (const command of NEW_COMMANDS) expect(resolveCommand(command)?.command).toBe(command);
    // Existing commands keep their aliases.
    expect(resolveCommand('E')?.command).toBe('ERASE');
    expect(resolveCommand('EXT')).toBeNull();
  });

  it('has localized help for every new command in every language', () => {
    const english = drawingToolTranslations.en;
    for (const command of NEW_COMMANDS) {
      const entry = DRAWING_COMMAND_GUIDE.find((item) => item.command === command);
      expect(entry, command).toBeTruthy();
      expect(english[`commandGuide.${command}.name`]).toBe(entry.name);
      expect(english[`commandGuide.${command}.syntax`]).toBe(entry.syntax);
      expect(english[`commandGuide.${command}.description`]).toBe(entry.description);
    }
    const placeholders = (text) => [...String(text).matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]).sort();
    for (const [locale, dictionary] of Object.entries(drawingToolTranslations)) {
      expect(Object.keys(dictionary).sort(), locale).toEqual(Object.keys(english).sort());
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), `${locale} ${key}`).not.toBe('');
        expect(placeholders(value), `${locale} ${key}`).toEqual(placeholders(english[key]));
      }
      if (!locale.startsWith('en'))
        for (const command of NEW_COMMANDS.filter((item) => item !== 'ANGLE'))
          expect(dictionary[`commandGuide.${command}.syntax`], `${locale} ${command}`).not.toBe(
            english[`commandGuide.${command}.syntax`],
          );
    }
  });
});

describe('interactive modify tools', () => {
  it('FILLET takes a typed radius, two picks and replaces both lines with an arc', () => {
    const { api, calls } = fakeApi();
    const tools = createModifyTools(api);
    expect(tools.begin('fillet', '2')).toBe(true);
    expect(tools.settings.filletRadius).toBe(2);
    const first = line('a', p(0, 0), p(10, 0));
    const second = line('b', p(5, -5), p(5, 5));
    tools.click({ pick: first, cursor: p(1, 0) });
    expect(calls.replace).toHaveLength(0);
    tools.click({ pick: second, cursor: p(5, 4) });
    expect(calls.replace).toHaveLength(1);
    const [{ edits, additions }] = calls.replace;
    expect(edits.map((edit) => edit.pick.object)).toEqual(['a', 'b']);
    expect(edits[0].paths[0][1].x).toBeCloseTo(3);
    expect(additions).toHaveLength(1);
    expect(additions[0].like).toBe(first);
    // Typed options are consumed; other commands fall through to the command line.
    expect(tools.input('R 0')).toBe(true);
    expect(tools.settings.filletRadius).toBe(0);
    expect(tools.input('LINE')).toBe(false);
    expect(tools.input('')).toBe(true);
    expect(calls.finish).toBe(1);
  });

  it('FILLET rejects picking the same object twice and reports errors', () => {
    const { api, calls } = fakeApi();
    const tools = createModifyTools(api);
    tools.begin('fillet');
    const first = line('a', p(0, 0), p(10, 0));
    tools.click({ pick: first, cursor: p(1, 0) });
    tools.click({ pick: first, cursor: p(9, 0) });
    expect(calls.replace).toHaveLength(0);
    expect(calls.prompts.some((text) => /different/.test(text))).toBe(true);
    tools.click({ pick: null, cursor: p(1, 0) });
    expect(calls.prompts.at(-1)).toMatch(/No line/);
  });

  it('CHAMFER, EXTEND, BREAK, LENGTHEN and BREAKATPOINT edit through the viewport API', () => {
    const { api, calls } = fakeApi();
    const tools = createModifyTools(api);
    tools.begin('chamfer', '2,3');
    tools.click({ pick: line('a', p(0, 0), p(10, 0)), cursor: p(1, 0) });
    tools.click({ pick: line('b', p(10, 1), p(10, 10)), cursor: p(10, 9) });
    expect(calls.replace.at(-1).additions[0].points).toHaveLength(2);

    tools.begin('extend');
    tools.click({ pick: line('c', p(0, 0), p(5, 0)), cursor: p(4.5, 0) });
    expect(calls.replace.at(-1).edits[0].paths[0][1]).toEqual({ x: 10, z: 0 });

    tools.begin('break');
    const target = line('d', p(0, 0), p(10, 0));
    tools.click({ pick: target, point: p(2, 0) });
    tools.click({ point: p(4, 0) });
    expect(calls.replace.at(-1).edits[0].paths).toHaveLength(2);

    tools.begin('lengthen');
    tools.click({ pick: target, cursor: p(10, 0) });
    expect(calls.replace).toHaveLength(3);
    expect(tools.input('-4')).toBe(true);
    tools.click({ pick: target, cursor: p(10, 0) });
    expect(calls.replace.at(-1).edits[0].paths[0][1].x).toBeCloseTo(6);

    tools.begin('breakatpoint');
    tools.click({ pick: target, point: p(5, 0) });
    expect(calls.replace.at(-1).edits[0].paths).toHaveLength(2);
  });

  it('read-only drawings block edits but keep inquiry tools', () => {
    const { api, calls } = fakeApi({ readOnly: () => true });
    const tools = createModifyTools(api);
    tools.begin('extend');
    tools.click({ pick: line('c', p(0, 0), p(5, 0)), cursor: p(4.5, 0) });
    expect(calls.replace).toHaveLength(0);
    tools.begin('id');
    tools.click({ point: p(-12.5, 4) });
    expect(calls.prompts.at(-1)).toBe('ID: X = 12.5  Y = 4');
  });

  it('POLYGON, ARRAYPOLAR, ANGLE and ID follow their click sequences', () => {
    const { api, calls } = fakeApi();
    const tools = createModifyTools(api);
    tools.begin('ngon', '5');
    tools.click({ point: p(0, 0) });
    tools.click({ point: p(10, 0) });
    expect(calls.polylines[0].points).toHaveLength(5);
    expect(calls.polylines[0].closed).toBe(true);
    expect(tools.input('C')).toBe(true);
    expect(tools.settings.inscribed).toBe(false);

    expect(tools.begin('arraypolar', '', [])).toBe(false);
    expect(calls.prompts.at(-1)).toMatch(/Select objects/);
    tools.begin('arraypolar', '4', ['x', 'y']);
    tools.click({ point: p(0, 0) });
    expect(calls.arrays[0].angles).toHaveLength(3);
    expect(calls.prompts.at(-1)).toMatch(/created 6/);

    tools.begin('angle');
    tools.click({ pick: line('a', p(0, 0), p(10, 0)), cursor: p(8, 0) });
    tools.click({ pick: line('b', p(0, 0), p(0, 10)), cursor: p(0, 8) });
    expect(calls.prompts.at(-1)).toBe('ANGLE: 90° (supplement 90°)');
  });
});

describe('selection modify commands', () => {
  it('JOIN merges touching lines and DIVIDE / ARRAYRECT validate input', () => {
    const objects = [
      { item: line('a', p(0, 0), p(5, 0)) },
      { item: line('b', p(5, 0), p(5, 5)) },
      { item: line('c', p(20, 0), p(30, 0)) },
    ];
    const { api, calls } = fakeApi({ selection: () => objects });
    expect(joinSelection(api)).toMatch(/2 object\(s\) joined into 1/);
    const { edits, additions } = calls.replace[0];
    expect(edits.map((edit) => edit.pick.object).sort()).toEqual(['a', 'b']);
    expect(additions[0].points).toHaveLength(3);
    expect(divideSelection(api, 4)).toMatch(/placed 9/);
    expect(calls.points).toHaveLength(9);
    expect(divideSelection(api, 1)).toBe('The value is not valid.');
    expect(rectangularArraySelection(api, 2, 2, 10, 10)).toMatch(/created 9/);
    expect(rectangularArraySelection(api, 1, 1, 10, 10)).toBe('The value is not valid.');
    const empty = fakeApi().api;
    expect(joinSelection(empty)).toBe('Select objects first.');
  });
});
