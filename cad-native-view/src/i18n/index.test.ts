import { describe, expect, it } from 'vitest';
import { dictionaries, isLocaleCode, locales } from './index';

describe('locale dictionaries', () => {
  it('provides every translation key for every supported locale', () => {
    const englishKeys = Object.keys(dictionaries.en).sort();

    for (const locale of locales) {
      expect(Object.keys(dictionaries[locale.code]).sort()).toEqual(englishKeys);
    }
  });

  it('uses translated dictionaries for all requested languages', () => {
    for (const code of ['fr', 'de', 'hi', 'ko', 'ja', 'zh'] as const) {
      expect(dictionaries[code]['menu.move']).not.toBe(dictionaries.en['menu.move']);
      expect(dictionaries[code]['snap.endpoint']).not.toBe(dictionaries.en['snap.endpoint']);
    }
  });

  it('includes Australian English as a regional variant', () => {
    expect(dictionaries['en-AU']['properties.color']).toBe('Colour');
    expect(dictionaries['en-AU']['snap.center']).toBe('Centre');
  });

  it('validates only supported locale codes', () => {
    expect(isLocaleCode('hi')).toBe(true);
    expect(isLocaleCode('en-AU')).toBe(true);
    expect(isLocaleCode('xx')).toBe(false);
  });
});
