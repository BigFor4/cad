import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaintBucket } from 'lucide-react';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const threeVendorEntries = {
  signals: resolve(projectRoot, 'scripts/entries/signals.mjs'),
  'tiptap-core': '@tiptap/core',
  'tiptap-state': '@tiptap/pm/state',
  'tiptap-view': '@tiptap/pm/view',
  'tiptap-starter-kit': '@tiptap/starter-kit',
  'tiptap-text-style': '@tiptap/extension-text-style',
  'tiptap-color': '@tiptap/extension-color',
  'tiptap-underline': '@tiptap/extension-underline',
};

// A single split build shares one ProseMirror instance between all entrypoints.
// The files stay local: the legacy public Three runtime needs no CDN imports.
export async function buildThreeVendor() {
  const outdir = resolve(projectRoot, 'public/vendor');
  await mkdir(outdir, { recursive: true });
  await writeFile(
    resolve(projectRoot, 'public/cad-native/paint-icon.svg'),
    '<!-- Lucide PaintBucket, ISC License: https://lucide.dev/license -->' +
      renderToStaticMarkup(createElement(PaintBucket, { size: 24, strokeWidth: 1.7 })),
  );
  await build({
    absWorkingDir: projectRoot,
    entryPoints: threeVendorEntries,
    outdir,
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    sourcemap: false,
    chunkNames: 'chunks/[name]-[hash]',
    external: ['three'],
    plugins: [
      {
        name: 'legacy-signals-esm',
        setup(builder) {
          builder.onLoad({ filter: /[/\\]signals\.min\.js$/ }, async ({ path }) => ({
            // The original is UMD in a type:module package. Supply its CommonJS
            // branch lexically; execute the source normally without eval.
            contents: `const module = { exports: {} };\n(function () {\n${await readFile(path, 'utf8')}\n}).call({});\nexport default module.exports;\n`,
            loader: 'js',
            resolveDir: dirname(path),
          }));
        },
      },
    ],
    legalComments: 'eof',
    logLevel: 'warning',
  });
  await writeFile(resolve(outdir, '.gitignore'), '*\n!.gitignore\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildThreeVendor();
}
