import { useState, type FormEvent } from 'react';
import { useTranslation } from '../i18n';
import { navigate, oauthStartUrl, postAccount, type Account } from '../lib/accountClient';
import { PasswordField } from './PasswordField';
import { ProviderMark } from './OAuthButtons';
import { useSignInProviders } from '../lib/signInProviders';

// Profile, password (set or change) and sign-in methods. One account may sign in with
// email/username + password and with any linked Google, GitHub or Facebook account.
export function AccountSettings({
  user,
  onUser,
  onSignedOut,
}: {
  user: Account;
  onUser: (user: Account) => void;
  onSignedOut: (message: string) => void;
}) {
  const { t } = useTranslation();
  const providers = useSignInProviders();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const identities = user.identities || [];
  const labelOf = (id: string) => providers?.find((p) => p.id === id)?.label || id;
  async function run(kind: string, work: () => Promise<void>) {
    setPending(kind);
    setError('');
    setMessage('');
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('account.genericError'));
    } finally {
      setPending('');
    }
  }
  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run('profile', async () => {
      onUser(
        await postAccount<Account>('/auth/profile', {
          name: form.get('name'),
          username: String(form.get('username') || '').trim(),
        }),
      );
      setMessage(t('auth.profileSaved'));
    });
  }
  function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const form = new FormData(target);
    const password = String(form.get('password') || '');
    void run('password', async () => {
      if (password !== form.get('confirm')) throw new Error(t('account.passwordMismatch'));
      if (user.hasPassword) {
        // Changing the password signs out every session, including this one.
        await postAccount('/auth/change-password', {
          currentPassword: form.get('currentPassword'),
          password,
        });
        onSignedOut(t('account.passwordChanged'));
        return;
      }
      onUser(await postAccount<Account>('/auth/set-password', { password }));
      target.reset();
      setMessage(t('auth.passwordSet'));
    });
  }
  return (
    <div className="account-settings">
      {error && (
        <p className="portal-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="portal-success" role="status">
          {message}
        </p>
      )}
      <section aria-labelledby="account-profile">
        <h2 id="account-profile">{t('auth.profile')}</h2>
        <p className="portal-muted">
          {user.email} · {user.verified ? t('account.verified') : t('account.unverified')}{' '}
          {!user.verified && (
            <button
              type="button"
              className="text-link"
              onClick={() =>
                void run('verify', async () => {
                  await postAccount('/auth/resend-verification');
                  setMessage(t('account.verifySent'));
                })
              }
            >
              {t('account.resend')}
            </button>
          )}
        </p>
        <form onSubmit={saveProfile}>
          <label>
            {t('account.name')}
            <input
              name="name"
              autoComplete="name"
              maxLength={100}
              required
              defaultValue={user.name}
            />
          </label>
          <label>
            {t('auth.username')}
            <input
              name="username"
              autoComplete="username"
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}"
              defaultValue={user.username || ''}
              aria-describedby="username-hint"
            />
          </label>
          <small id="username-hint" className="portal-muted">
            {t('auth.usernameHint')}
          </small>
          <button className="button primary auth-submit" disabled={!!pending}>
            {pending === 'profile' ? t('account.processing') : t('auth.saveProfile')}
          </button>
        </form>
      </section>
      <section aria-labelledby="account-password">
        <h2 id="account-password">{t('auth.passwordSection')}</h2>
        {!user.hasPassword && (
          <p className="portal-muted">
            {t('auth.setPasswordHint', {
              providers: identities.map((i) => labelOf(i.provider)).join(', '),
            })}
          </p>
        )}
        <form key={user.hasPassword ? 'change' : 'set'} onSubmit={savePassword}>
          {user.hasPassword && (
            <PasswordField
              label={t('account.currentPassword')}
              name="currentPassword"
              autoComplete="current-password"
            />
          )}
          <PasswordField
            label={user.hasPassword ? t('account.newPassword') : t('account.password')}
            name="password"
            autoComplete="new-password"
            minLength={10}
          />
          <PasswordField
            label={t('account.confirm')}
            name="confirm"
            autoComplete="new-password"
            minLength={10}
          />
          <button className="button primary auth-submit" disabled={!!pending}>
            {pending === 'password'
              ? t('account.processing')
              : user.hasPassword
                ? t('account.changePassword')
                : t('auth.setPassword')}
          </button>
        </form>
      </section>
      <section aria-labelledby="account-methods">
        <h2 id="account-methods">{t('auth.methods')}</h2>
        <p className="portal-muted">{t('auth.methodsHint')}</p>
        <ul className="sign-in-methods">
          <li>
            <span className="provider-mark provider-password" aria-hidden="true">
              ••
            </span>
            <span className="method-name">{t('auth.passwordMethod')}</span>
            <span className="method-state">
              {user.hasPassword ? t('auth.linked') : t('auth.notLinked')}
              {user.username ? ` · ${user.username}` : ''}
            </span>
          </li>
          {(providers || []).map((provider) => {
            const identity = identities.find((i) => i.provider === provider.id);
            return (
              <li key={provider.id}>
                <ProviderMark id={provider.id} />
                <span className="method-name">{provider.label}</span>
                <span className="method-state">
                  {identity
                    ? `${t('auth.linked')}${identity.email ? ` · ${identity.email}` : ''}`
                    : t('auth.notLinked')}
                </span>
                {identity ? (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!!pending}
                    onClick={() =>
                      void run('unlink', async () => {
                        onUser(
                          await postAccount<Account>('/auth/unlink', { provider: provider.id }),
                        );
                        setMessage(t('auth.unlinkedDone', { provider: provider.label }));
                      })
                    }
                  >
                    {t('auth.unlink')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!!pending}
                    onClick={() =>
                      window.location.assign(oauthStartUrl(provider.id, 'link', '/account'))
                    }
                  >
                    {t('auth.link')}
                  </button>
                )}
              </li>
            );
          })}
          {/* Linked accounts whose provider was switched off on the server stay removable. */}
          {identities
            .filter((i) => providers && !providers.some((p) => p.id === i.provider))
            .map((identity) => (
              <li key={identity.provider}>
                <ProviderMark id={identity.provider} />
                <span className="method-name">{identity.provider}</span>
                <span className="method-state">{t('auth.linked')}</span>
                <button
                  type="button"
                  className="button secondary"
                  disabled={!!pending}
                  onClick={() =>
                    void run('unlink', async () => {
                      onUser(
                        await postAccount<Account>('/auth/unlink', { provider: identity.provider }),
                      );
                    })
                  }
                >
                  {t('auth.unlink')}
                </button>
              </li>
            ))}
        </ul>
        {providers && !providers.length && <p className="portal-muted">{t('auth.noProviders')}</p>}
      </section>
      <button type="button" className="text-link" onClick={() => navigate('/files')}>
        {t('account.library')}
      </button>
    </div>
  );
}
