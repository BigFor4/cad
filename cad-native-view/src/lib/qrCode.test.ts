import { describe, expect, it } from 'vitest';
import { qrModules, qrPath } from './qrCode';

const uri =
  'otpauth://totp/CAD%20Native%3Aui-security-8f8366fb%40example.com?secret=OSH4NF2SGDXBEGTECRK5Y4XD4UMV5I6C&issuer=CAD%20Native&digits=6&period=30';

function finderAt(modules: boolean[][], top: number, left: number) {
  // 7×7 finder: dark outer ring, light ring, dark 3×3 centre.
  for (let y = 0; y < 7; y++)
    for (let x = 0; x < 7; x++) {
      const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      if (modules[top + y][left + x] !== (ring !== 2)) return false;
    }
  return true;
}

describe('authenticator QR code', () => {
  it('encodes an otpauth URI as a square symbol with the three finder patterns', () => {
    const modules = qrModules(uri);
    const size = modules.length;
    expect((size - 17) % 4).toBe(0);
    expect(size).toBeGreaterThanOrEqual(37);
    expect(modules.every((row) => row.length === size)).toBe(true);
    expect(finderAt(modules, 0, 0)).toBe(true);
    expect(finderAt(modules, 0, size - 7)).toBe(true);
    expect(finderAt(modules, size - 7, 0)).toBe(true);
    expect(qrModules(uri)).toEqual(modules);
  });

  it('draws one unit square per dark module inside the quiet zone', () => {
    const modules = qrModules(uri);
    const { path, size } = qrPath(modules);
    expect(size).toBe(modules.length + 8);
    expect(path.split('M').length - 1).toBe(modules.flat().filter(Boolean).length);
    expect(path.startsWith('M4 4h1v1h-1z')).toBe(true);
  });
});
