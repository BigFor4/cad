import { useTranslation } from '../i18n';
import { oauthStartUrl } from '../lib/accountClient';
import { useSignInProviders } from '../lib/signInProviders';

const providerMarks: Record<string, string> = { google: 'G', github: 'GH', facebook: 'f' };

export function ProviderMark({ id }: { id: string }) {
  return (
    <span className={`provider-mark provider-${id}`} aria-hidden="true">
      {providerMarks[id] || id.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function OAuthButtons({ next }: { next?: string }) {
  const { t } = useTranslation();
  const providers = useSignInProviders();
  if (!providers?.length) return null;
  return (
    <div className="oauth-sign-in">
      <div className="oauth-divider">
        <span>{t('auth.or')}</span>
      </div>
      {providers.map((provider) => (
        <button
          key={provider.id}
          type="button"
          className={`button secondary oauth-button oauth-${provider.id}`}
          onClick={() => window.location.assign(oauthStartUrl(provider.id, 'login', next))}
        >
          <ProviderMark id={provider.id} />
          {t('auth.continueWith', { provider: provider.label })}
        </button>
      ))}
    </div>
  );
}
