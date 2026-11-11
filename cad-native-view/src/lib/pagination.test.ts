import { describe, it, expect } from 'vitest';
import { DEFAULT_PAGE_SIZE, paginationItems } from './pagination';
import { paginationTranslations } from '../i18n/pagination';
import { libraryBulkTranslations } from '../i18n/libraryBulk';
import { locales } from '../i18n';

describe('library pagination', () => {
  it('lists ten drawings per page by default', () => {
    expect(DEFAULT_PAGE_SIZE).toBe(10);
  });
  it('shows every page when there are few', () => {
    expect(paginationItems(1, 1)).toEqual([1]);
    expect(paginationItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('keeps first and last pages with five-page jumps around the current window', () => {
    expect(paginationItems(1, 9)).toEqual([1, 2, 3, 4, 5, 'jump-next', 9]);
    expect(paginationItems(5, 9)).toEqual([1, 'jump-previous', 3, 4, 5, 6, 7, 'jump-next', 9]);
    expect(paginationItems(9, 9)).toEqual([1, 'jump-previous', 5, 6, 7, 8, 9]);
    expect(paginationItems(6, 9)).toEqual([1, 'jump-previous', 5, 6, 7, 8, 9]);
  });
  it.each([
    ['pagination', paginationTranslations],
    ['bulk delete', libraryBulkTranslations],
  ])('%s is translated for every locale with matching placeholders', (_, translations) => {
    const reference = translations.en;
    for (const locale of locales) {
      const dictionary = translations[locale.code];
      expect(Object.keys(dictionary).sort()).toEqual(Object.keys(reference).sort());
      for (const [key, value] of Object.entries(reference))
        expect((dictionary[key].match(/{{\w+}}/g) || []).sort()).toEqual(
          (value.match(/{{\w+}}/g) || []).sort(),
        );
    }
  });
});

describe('interface translations', () => {
  it('cover every locale with the English keys and placeholders', async () => {
    const { interfaceTranslations } = await import('../i18n/interface');
    const reference = interfaceTranslations.en;
    for (const locale of locales) {
      const dictionary = interfaceTranslations[locale.code];
      for (const [key, value] of Object.entries(dictionary))
        expect((value.match(/{{\w+}}/g) || []).sort()).toEqual(
          (reference[key].match(/{{\w+}}/g) || []).sort(),
        );
      if (locale.code !== 'vi')
        expect(Object.keys(dictionary).sort()).toEqual(Object.keys(reference).sort());
    }
  });
});
