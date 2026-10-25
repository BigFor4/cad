import { i18n, locales, useTranslation } from '../i18n';

export function LocaleSelector() {
  const { t } = useTranslation();
  return (
    <select
      className="locale-selector"
      aria-label={t('common.language')}
      value={i18n.resolvedLanguage || i18n.language}
      onChange={(event) => void i18n.changeLanguage(event.target.value)}
    >
      {locales.map((locale) => (
        <option key={locale.code} value={locale.code}>
          {locale.nativeLabel}
        </option>
      ))}
    </select>
  );
}
