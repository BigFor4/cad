import { describe, it, expect } from 'vitest';
import { libraryTranslations } from './library';
import { locales } from './index';

describe('version and download translations', () => {
  it('covers every locale with matching placeholders', () => {
    const reference = libraryTranslations.en;
    for (const locale of locales) {
      const dictionary = libraryTranslations[locale.code];
      expect(Object.keys(dictionary).sort()).toEqual(Object.keys(reference).sort());
      for (const [key, value] of Object.entries(reference)) {
        expect(dictionary[key]?.trim()).toBeTruthy();
        expect((dictionary[key].match(/{{\w+}}/g) || []).sort()).toEqual(
          (value.match(/{{\w+}}/g) || []).sort(),
        );
      }
    }
  });
});
