import { describe, expect, it } from 'vitest';
import { normalizeRichText, replaceRichTextValue, richTextValue } from '../../public/Three/js/DrawingRichText.mjs';
import { textRuntimeTranslations } from '../i18n/textRuntime';

describe('plain Properties text edit', () => {
  const doc = { version: 1, paragraphs: [
    { align: 'center', lineSpacing: 1.6, runs: [
      { text: 'SMALL ', textSize: 12, fontFamily: 'Arial', bold: true, color: '#ff0000' },
      { text: 'REV', textSize: 5, fontFamily: 'Arial', italic: true, color: '#00ff00' },
    ] },
    { align: 'right', lineSpacing: 2, runs: [{ text: '末尾🙂', textSize: 9, underline: true }] },
  ] };
  it('preserves unaffected mixed styles, paragraph spacing and Unicode', () => {
    const result = replaceRichTextValue(doc, 'SMALL NEW REV\n末尾🙂');
    expect(richTextValue(result)).toBe('SMALL NEW REV\n末尾🙂');
    expect(result.paragraphs[0].runs.at(-1)).toEqual(doc.paragraphs[0].runs[1]);
    expect(result.paragraphs[1]).toEqual(doc.paragraphs[1]);
    expect(result.paragraphs[0].lineSpacing).toBe(1.6);
    expect(doc.paragraphs[0].runs[0].text).toBe('SMALL ');
  });
  it('supports deleting the entire contents without losing the insertion style', () => {
    const result = replaceRichTextValue(doc, '');
    expect(richTextValue(result)).toBe('');
    expect(result.paragraphs[0].runs[0]).toEqual({ ...doc.paragraphs[0].runs[0], text: '' });
  });
  it('does not clamp existing CAD sizes and paragraph spacing to toolbar input limits',()=>{
    const original={paragraphs:[{align:'center',lineSpacing:.75,runs:[{text:'Large',textSize:5000},{text:'Small',textSize:.000000001}]},{align:'left',lineSpacing:4,runs:[{text:'Other line',textSize:12}]}]};
    const normalized=normalizeRichText(original);
    expect(normalized.paragraphs.flatMap(p=>p.runs).map(r=>r.textSize)).toEqual([5000,.000000001,12]);
    expect(normalized.paragraphs.map(p=>p.lineSpacing)).toEqual([.75,4]);
  });
});

it('translates the runtime text controls in all nine locales', () => {
  const keys = Object.keys(textRuntimeTranslations.en);
  expect(Object.keys(textRuntimeTranslations)).toHaveLength(9);
  for (const dictionary of Object.values(textRuntimeTranslations)) {
    expect(Object.keys(dictionary)).toEqual(keys);
    expect(Object.values(dictionary).every(value => typeof value === 'string' && value.trim())).toBe(true);
  }
});
