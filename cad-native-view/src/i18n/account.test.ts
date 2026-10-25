import { describe, expect, it } from 'vitest';
import { accountTranslations } from './account';
import { locales } from './index';

describe('account and library translations', () => {
  it('covers all supported languages with matching placeholders', () => {
    const english = accountTranslations.en;
    for (const { code } of locales) {
      const dictionary = accountTranslations[code];
      expect(Object.keys(dictionary).sort()).toEqual(Object.keys(english).sort());
      for (const key of Object.keys(english) as (keyof typeof english)[]) {
        expect(dictionary[key].trim()).not.toBe('');
        expect(dictionary[key].match(/{{\w+}}/g) || []).toEqual(
          english[key].match(/{{\w+}}/g) || [],
        );
      }
    }
  });
});
