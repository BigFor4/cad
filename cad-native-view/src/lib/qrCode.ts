import qrcode from 'qrcode-generator';

/** QR modules (true = dark) for text, smallest version that fits at error correction level M. */
export function qrModules(text: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => qr.isDark(row, col)),
  );
}

/** One SVG path for the dark modules, offset by the 4-module quiet zone scanners need. */
export function qrPath(modules: boolean[][], quiet = 4) {
  let path = '';
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }),
  );
  return { path, size: modules.length + quiet * 2 };
}
