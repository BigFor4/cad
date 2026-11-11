import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from '../i18n';
import { navigate, oauthStartUrl, postAccount, type Account } from '../lib/accountClient';
import { useAccountAction } from '../lib/accountAction';
import { useSignInProviders } from '../lib/signInProviders';
import { PasswordField } from './PasswordField';
import { ProviderMark } from './OAuthButtons';
import { ChangeEmailSection } from './account/ChangeEmailSection';
import { DeleteAccountSection } from './account/DeleteAccountSection';
import { Feedback } from './account/Feedback';
import { SessionsSection } from './account/SessionsSection';
import { TwoFactorSection } from './account/TwoFactorSection';

const tabs = ['profile', 'security', 'sessions', 'delete'] as const;
type Tab = (typeof tabs)[number];
const tabLabels: Record<Tab, string> = {
  profile: 'auth.tabProfile',
  security: 'auth.tabSecurity',
  sessions: 'auth.tabSessions',
  delete: 'auth.tabDelete',
};

// Profile and email, password + two-step verification + sign-in methods, signed-in devices,
// and account deletion. One account may sign in with email/username + password and with any
// linked Google, GitHub or Facebook account.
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
  const [tab, setTab] = useState<Tab>(() => {
    const hash = window.location.hash.slice(1) as Tab;
    return tabs.includes(hash) ? hash : 'profile';
  });
  useEffect(() => {
    // Links such as /account#security also switch tabs while this page is open.
    const follow = () => {
      const hash = window.location.hash.slice(1) as Tab;
      if (tabs.includes(hash)) setTab(hash);
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  function select(next: Tab) {
    setTab(next);
    window.history.replaceState(null, '', `${window.location.pathname}#${next}`);
  }
  return (
    <div className="account-settings">
      <p className="portal-muted">
        {user.email} · {user.verified ? t('account.verified') : t('account.unverified')}
      </p>
      <div className="settings-tabs" role="tablist" aria-label={t('account.account')}>
        {tabs.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`settings-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`settings-panel-${id}`}
            className={tab === id ? 'active' : ''}
            onClick={() => select(id)}
          >
            {t(tabLabels[id])}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`settings-panel-${tab}`}
        aria-labelledby={`settings-tab-${tab}`}
        className="settings-panel"
      >
        {tab === 'profile' && (
          <>
            <ProfileSection user={user} onUser={onUser} />
            <ChangeEmailSection user={user} />
          </>
        )}
        {tab === 'security' && (
          <>
            <PasswordSection user={user} onUser={onUser} onSignedOut={onSignedOut} />
            <TwoFactorSection user={user} onUser={onUser} />
            <MethodsSection user={user} onUser={onUser} />
          </>
        )}
        {tab === 'sessions' && <SessionsSection onSignedOut={onSignedOut} />}
        {tab === 'delete' && <DeleteAccountSection user={user} onSignedOut={onSignedOut} />}
      </div>
      <button type="button" className="text-link" onClick={() => navigate('/files')}>
        {t('account.library')}
      </button>
    </div>
  );
}

function ProfileSection({ user, onUser }: { user: Account; onUser: (user: Account) => void }) {
  const { t } = useTranslation();
  const { pending, error, message, setMessage, run } = useAccountAction();
  function submit(event: FormEvent<HTMLFormElement>) {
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
  return (
    <section aria-labelledby="account-profile">
      <h2 id="account-profile">{t('auth.profile')}</h2>
      <Feedback error={error} message={message} />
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
      <form onSubmit={submit}>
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
  );
}

function PasswordSection({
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
  const { pending, error, message, setMessage, run } = useAccountAction();
  const labelOf = (id: string) => providers?.find((p) => p.id === id)?.label || id;
  function submit(event: FormEvent<HTMLFormElement>) {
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
    <section aria-labelledby="account-password">
      <h2 id="account-password">{t('auth.passwordSection')}</h2>
      {!user.hasPassword && (
        <p className="portal-muted">
          {t('auth.setPasswordHint', {
            providers: (user.identities || []).map((i) => labelOf(i.provider)).join(', '),
          })}
        </p>
      )}
      <Feedback error={error} message={message} />
      <form key={user.hasPassword ? 'change' : 'set'} onSubmit={submit}>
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
  );
}

function MethodsSection({ user, onUser }: { user: Account; onUser: (user: Account) => void }) {
  const { t } = useTranslation();
  const providers = useSignInProviders();
  const { pending, error, message, setMessage, run } = useAccountAction();
  const identities = user.identities || [];
  return (
    <section aria-labelledby="account-methods">
      <h2 id="account-methods">{t('auth.methods')}</h2>
      <p className="portal-muted">{t('auth.methodsHint')}</p>
      <Feedback error={error} message={message} />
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
                  : provider.enabled
                    ? t('auth.notLinked')
                    : t('auth.providerNotConfigured')}
              </span>
              {identity ? (
                <button
                  type="button"
                  className="button secondary"
                  disabled={!!pending}
                  onClick={() =>
                    void run('unlink', async () => {
                      onUser(await postAccount<Account>('/auth/unlink', { provider: provider.id }));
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
                  disabled={!!pending || !provider.enabled}
                  title={provider.enabled ? undefined : t('auth.providerNotConfigured')}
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
      </ul>
      {providers && !providers.some((p) => p.enabled) && (
        <p className="portal-muted">{t('auth.noProviders')}</p>
      )}
    </section>
  );
}
