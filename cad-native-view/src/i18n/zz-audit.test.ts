// Temporary i18n audit (QA only): prints a report, asserts nothing.
import { it } from 'vitest';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { i18n, locales } from './index';

function files(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(tsx?|jsx?|mjs)$/.test(name) && !/\.test\./.test(name)) out.push(path);
  }
  return out;
}

it('audit', () => {
  const bundles = Object.fromEntries(
    locales.map((l) => [l.code, i18n.getResourceBundle(l.code, 'translation') as Record<string, string>]),
  );
  const en = bundles.en;
  const report: Record<string, unknown> = {};
  for (const { code } of locales) {
    if (code === 'en') continue;
    const bundle = bundles[code];
    const missing = Object.keys(en).filter((k) => !(k in bundle));
    const extra = Object.keys(bundle).filter((k) => !(k in en));
    const same =
      code === 'en-AU'
        ? []
        : Object.keys(en).filter(
            (k) => k in bundle && bundle[k] === en[k] && /[a-z]{3,}/i.test(en[k]) && !/^[A-Z0-9 _./-]+$/.test(en[k]),
          );
    report[code] = { total: Object.keys(bundle).length, missing, extra, sameAsEnglish: same.map((k) => `${k} = ${en[k]}`) };
  }
  // Keys referenced by literal t('...') / i18n.t('...') / translate('...') calls.
  const used = new Map<string, string[]>();
  for (const path of [...files('src'), ...files('public/Three/js').filter((p) => !/libs|build/.test(p))]) {
    const text = readFileSync(path, 'utf8');
    for (const match of text.matchAll(/\b(?:t|i18n\.t|translate)\(\s*['"`]([a-zA-Z][\w-]*(?:\.[\w-]+)+)['"`]/g)) {
      const list = used.get(match[1]) || [];
      list.push(path);
      used.set(match[1], list);
    }
  }
  report.usedButUndefined = [...used].filter(([k]) => !(k in en)).map(([k, p]) => `${k} @ ${[...new Set(p)].join(',')}`);
  writeFileSync(process.env.AUDIT_OUT || 'i18n-audit.json', JSON.stringify(report, null, 1));
});
