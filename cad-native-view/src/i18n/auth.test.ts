import { describe, expect, it } from 'vitest';
import { authTranslations } from './auth';
import { locales } from './index';

describe('sign-in method translations', () => {
  it('cover every locale with the English keys and placeholders', () => {
    const reference = authTranslations.en;
    for (const locale of locales) {
      const dictionary = authTranslations[locale.code];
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
