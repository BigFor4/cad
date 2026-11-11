import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en, type TranslationDictionary, type TranslationKey } from './en';
import { enAU } from './en-AU';
import { vi } from './vi';
import { fr } from './fr';
import { de } from './de';
import { hi } from './hi';
import { ko } from './ko';
import { ja } from './ja';
import { zh } from './zh';
import { accountTranslations } from './account';
import { libraryTranslations } from './library';
import { jobTranslations } from './jobs';
import { editorParityTranslations } from './editorParity';
import { textRuntimeTranslations } from './textRuntime';
import { paginationTranslations } from './pagination';
import { libraryBulkTranslations } from './libraryBulk';
import { interfaceTranslations } from './interface';
import { authTranslations } from './auth';
import { drawingToolTranslations } from './drawingTools';
import { accountSecurityTranslations } from './accountSecurity';

export const locales = [
  { code: 'vi', label: 'Vietnamese', nativeLabel: 'Tiếng Việt' },
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'hi', label: 'Hindi (India)', nativeLabel: 'हिन्दी (भारत)' },
  { code: 'en-AU', label: 'English (Australia)', nativeLabel: 'English (Australia)' },
  { code: 'ko', label: 'Korean', nativeLabel: '한국어' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'zh', label: 'Chinese', nativeLabel: '中文' },
] as const;

export type LocaleCode = (typeof locales)[number]['code'];
export type { TranslationDictionary, TranslationKey };

const storageKey = 'cad-native-view.locale';
export function isLocaleCode(value: unknown): value is LocaleCode {
  return locales.some((locale) => locale.code === value);
}

function initialLocale(): LocaleCode {
  try {
    const saved = localStorage.getItem(storageKey);
    return isLocaleCode(saved) ? saved : 'vi';
  } catch {
    return 'vi';
  }
}

export const dictionaries: Record<LocaleCode, TranslationDictionary> = {
  vi,
  en,
  'en-AU': enAU,
  fr,
  de,
  hi,
  ko,
  ja,
  zh,
};

void i18n.use(initReactI18next).init({
  resources: Object.fromEntries(
    Object.entries(dictionaries).map(([code, translation]) => [
      code,
      {
        translation: {
          ...translation,
          ...editorParityTranslations.en,
          ...editorParityTranslations[code],
          ...interfaceTranslations[code],
          ...accountTranslations[code as LocaleCode],
          ...libraryTranslations[code],
          ...jobTranslations[code],
          ...textRuntimeTranslations[code],
          ...paginationTranslations[code],
          ...libraryBulkTranslations[code],
          ...authTranslations[code],
          ...drawingToolTranslations[code],
          ...accountSecurityTranslations[code],
        },
      },
    ]),
  ),
  lng: initialLocale(),
  fallbackLng: 'en',
  supportedLngs: locales.map((locale) => locale.code),
  load: 'currentOnly',
  keySeparator: false,
  returnEmptyString: false,
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

// The legacy drawing runtime (public/Three/js) reads UI text through this hook.
(
  globalThis as { cadNativeTranslate?: (key: string, options?: Record<string, unknown>) => string }
).cadNativeTranslate = (key, options) => i18n.t(key, options);

function updateLocale(code: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = code;
  try {
    localStorage.setItem(storageKey, code);
  } catch {
    /* Storage may be disabled. */
  }
}
i18n.on('languageChanged', updateLocale);
updateLocale(i18n.language);

export function setLocale(code: LocaleCode) {
  return i18n.changeLanguage(code);
}

export { useTranslation } from 'react-i18next';
export { i18n };
export default i18n;
