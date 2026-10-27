import { describe, it, expect } from 'vitest';
import { resolveImportedTextDescriptor } from '../../public/Three/js/DrawingImportedText.mjs';
import { richTextValue, richTextToMText } from '../../public/Three/js/DrawingRichText.mjs';
import { parseNativeMText } from '../../public/Three/js/DrawingMTextParser.mjs';
describe('legacy packet MTEXT', () => {
  it('decodes native controls without inserting soft line wraps into editable content', () => {
    const raw = String.raw`{\H1.2x;\W0.8;\LNOTES:}\P\pxi-2,l2;1. DRAWINGS SHALL BE READ\P2. KEEP %%d AND \U+1EC7`;
    const object = {
      userData: {
        cadEntityId: 'instance-a',
        handle: '182B9',
        cadText: { geometry: { kind: 'MTEXT', text: raw, height: 250 } },
      },
    };
    const result = resolveImportedTextDescriptor(object);
    expect(result.text).toBe('NOTES:\n1. DRAWINGS SHALL BE READ\n2. KEEP ° AND ệ');
    expect(result.raw).toBe(raw);
    expect(result.style.nativeTextUnsupported).toBeNull();
    expect(result.style.richText.paragraphs[0].runs[0]).toMatchObject({
      textSize: 300,
      widthFactor: 0.8,
      underline: true,
    });
    expect(
      richTextValue(
        parseNativeMText(richTextToMText(result.style.richText, 250), { textSize: 250 }).doc,
      ),
    ).toBe(result.text);
    const other = resolveImportedTextDescriptor({
      userData: { ...object.userData, cadEntityId: 'instance-b' },
    });
    expect(other.sourceHandle).not.toBe(result.sourceHandle);
    expect(object.userData.cadText.geometry.text).toBe(raw);
  });
  it('keeps MTEXT width independent of STYLE width and uses the supported phase glyph', () => {
    const result = resolveImportedTextDescriptor({
      userData: {
        cadText: {
          geometry: { kind: 'MTEXT', text: '3%%c', height: 250 },
          textStyle: { widthFactor: 0.9 },
        },
      },
    });
    expect(result.text).toBe('3\u00d8');
    expect(result.style.richText.paragraphs[0].runs[0].widthFactor).toBe(1);
  });
});
