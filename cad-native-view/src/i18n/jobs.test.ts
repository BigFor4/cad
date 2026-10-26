import { expect, it } from 'vitest';
import { jobTranslations } from './jobs';
import { locales } from './index';

it('translates every conversion phase and notice in all nine locales', () => {
  const english = jobTranslations.en;
  for (const { code } of locales) {
    const dictionary = jobTranslations[code];
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(english).sort());
    for (const key of Object.keys(english)) {
      expect(dictionary[key].trim()).not.toBe('');
      expect(dictionary[key].match(/{{\w+}}/g) || []).toEqual(english[key].match(/{{\w+}}/g) || []);
    }
  }
});
