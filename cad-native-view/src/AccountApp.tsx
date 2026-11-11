import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { i18n, useTranslation } from './i18n';
import { LocaleSelector } from './components/LocaleSelector';
import { PasswordField } from './components/PasswordField';
import { AccountSettings } from './components/AccountSettings';
import { OAuthButtons } from './components/OAuthButtons';
import { TwoFactorLogin } from './components/account/TwoFactorLogin';
import { FileLibrary } from './components/FileLibrary';
import { ConversionNotifications } from './components/ConversionNotifications';
import {
  accountRequest,
  localizedError,
  navigate,
  postAccount,
  type Account,
} from './lib/accountClient';
import { CadNativeError, cadNativeClient } from './lib/cadNativeClient';
import type { NativeProgress } from './types/converter';
import './styles/account.scss';

const App = lazy(() => import('./App'));
const UPLOAD_CONCURRENCY = 3;
const QUEUE_RETRY_MS = 2000;

/** The source is already stored; a full per-account queue only delays its conversion. */
async function enqueueConversion(id: string, signal: AbortSignal) {
  for (;;) {
    try {
      return await cadNativeClient.ensureDrawingConversion({ id }, { signal });
    } catch (cause) {
      if (signal.aborted || !(cause instanceof CadNativeError && cause.code === 'QUEUE_FULL'))
        throw cause;
      await new Promise((resolve) => setTimeout(resolve, QUEUE_RETRY_MS));
    }
  }
}

// Google/GitHub/Facebook sign-in returns with ?oauthError=CODE, ?oauthLinked=provider or
// ?twoFactor=1 (code still needed): read it once, then drop it from the address bar so a
// reload does not repeat the message. Linking returns to the Security tab of /account.
function takeSignInResult() {
  const query = new URLSearchParams(window.location.search);
  const failed = query.get('oauthError'),
    linked = query.get('oauthLinked'),
    twoFactor = query.get('twoFactor') === '1';
  if (!failed && !linked && !twoFactor) return null;
  query.delete('oauthError');
  query.delete('oauthLinked');
  query.delete('twoFactor');
  const rest = query.toString();
  const hash = window.location.pathname === '/account' ? '#security' : window.location.hash;
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + hash);
  const label = linked
    ? { google: 'Google', github: 'GitHub', facebook: 'Facebook' }[linked] || linked
    : '';
  return {
    error: failed ? localizedError(failed) : '',
    message: linked ? i18n.t('auth.linkedDone', { provider: label }) : '',
    refresh: Boolean(linked),
    twoFactor,
  };
}

export default function AccountApp() {
  const { t } = useTranslation();
  const [path, setPath] = useState(window.location.pathname);
  const [routeKey, setRouteKey] = useState(window.location.pathname + window.location.search);
  const [user, setUser] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  // Password or provider accepted; waiting for the authenticator / recovery code.
  const [twoFactor, setTwoFactor] = useState(false);
  const [transfers, setTransfers] = useState<
    Record<string, NativeProgress & { filename: string; bytes: number }>
  >({});
  const uploadRef = useRef<HTMLInputElement>(null);
  const uploadOperation = useRef<AbortController | null>(null);
  useEffect(() => {
    const showSignInResult = () => {
      const result = takeSignInResult();
      if (!result) return;
      if (result.error) setError(result.error);
      if (result.message) setMessage(result.message);
      if (result.twoFactor) setTwoFactor(true);
      if (result.refresh)
        void accountRequest<Account>('/auth/me')
          .then(setUser)
          .catch(() => {});
    };
    const changed = () => {
      uploadOperation.current?.abort();
      setPath(window.location.pathname);
      setRouteKey(window.location.pathname + window.location.search);
      setError('');
      setMessage('');
      setTwoFactor(false);
      showSignInResult();
    };
    const expired = () => {
      setUser(null);
      navigate('/login');
    };
    window.addEventListener('popstate', changed);
    window.addEventListener('cad-session-expired', expired);
    showSignInResult();
    const controller = new AbortController();
    void accountRequest<Account>('/auth/me', { signal: controller.signal })
      .then(setUser)
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => {
      controller.abort();
      uploadOperation.current?.abort();
      window.removeEventListener('popstate', changed);
      window.removeEventListener('cad-session-expired', expired);
    };
  }, []);
  const publicPage = [
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/verify-email',
    '/confirm-email',
  ].includes(path);
  useEffect(() => {
    if (!checking && !user && !publicPage) navigate('/login');
  }, [checking, user, publicPage]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    setMessage('');
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    try {
      if (['/register', '/reset-password'].includes(path) && password !== form.get('confirm'))
        throw new Error(t('account.passwordMismatch'));
      const token = new URLSearchParams(window.location.search).get('token');
      if (path === '/login') {
        const account = await postAccount<Account | { twoFactorRequired: true }>('/auth/login', {
          email: form.get('email'),
          password,
          remember: form.get('remember') === 'on',
        });
        if ('twoFactorRequired' in account) {
          setTwoFactor(true);
          return;
        }
        setUser(account);
        navigate('/files');
      } else if (path === '/register') {
        const result = await postAccount<{ verificationSent: boolean }>('/auth/register', {
          name: form.get('name'),
          email: form.get('email'),
          password,
        });
        navigate('/login');
        setMessage(
          result.verificationSent ? t('account.registered') : t('account.registeredNoEmail'),
        );
      } else if (path === '/forgot-password') {
        await postAccount<{ message: string }>('/auth/forgot-password', {
          email: form.get('email'),
        });
        setMessage(t('account.emailRecoverySent'));
      } else if (path === '/verify-email') {
        await postAccount<{ message: string }>('/auth/verify-email', { token });
        setMessage(t('account.updated'));
        if (user) setUser({ ...user, verified: true });
      } else if (path === '/confirm-email') {
        await postAccount<{ message: string }>('/auth/confirm-email', { token });
        setMessage(t('auth.emailChanged'));
        if (user) setUser(await accountRequest<Account>('/auth/me'));
      } else {
        await postAccount<{ message: string }>('/auth/reset-password', { token, password });
        setMessage(t('account.updated'));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('account.genericError'));
    } finally {
      setPending(false);
    }
  }
  async function logout() {
    try {
      await postAccount('/auth/logout');
      setUser(null);
      navigate('/login');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('account.genericError'));
    }
  }
  async function upload(files: File[]) {
    const controller = new AbortController();
    uploadOperation.current?.abort();
    uploadOperation.current = controller;
    setPending(true);
    setError('');
    const keys = files.map((file, index) => `${index}:${file.name}`);
    setTransfers(
      Object.fromEntries(
        files.map((file, index) => [
          keys[index],
          { stage: 'uploading', message: file.name, filename: file.name, bytes: file.size },
        ]),
      ),
    );
    // Each upload is PUT + verify + enqueue; the worker converts in the
    // background, so a small pool overlaps network and verification latency.
    let next = 0;
    const worker = async () => {
      while (next < files.length && !controller.signal.aborted) {
        const index = next++,
          file = files[index],
          key = keys[index];
        try {
          const source = await cadNativeClient.uploadDrawing(file, {
            signal: controller.signal,
            onProgress: (progress) =>
              setTransfers((previous) => ({
                ...previous,
                [key]: { ...previous[key], ...progress, filename: file.name, bytes: file.size },
              })),
          });
          await enqueueConversion(source.sourceVersionId, controller.signal);
        } catch (cause) {
          if (!controller.signal.aborted)
            setError(cause instanceof Error ? cause.message : t('account.uploadError'));
        } finally {
          setTransfers((previous) => {
            const rest = { ...previous };
            delete rest[key];
            return rest;
          });
        }
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(UPLOAD_CONCURRENCY, files.length) }, worker));
    } finally {
      if (uploadOperation.current === controller) {
        uploadOperation.current = null;
        setPending(false);
        setTransfers({});
      }
    }
  }
  if (checking)
    return (
      <div className="portal-loading" role="status">
        {t('account.checking')}
      </div>
    );
  if (user && !publicPage && path !== '/files' && path !== '/account')
    return (
      <>
        <ConversionNotifications key={user.id} userId={user.id} />
        <Suspense
          fallback={
            <div className="portal-loading" role="status">
              {t('account.processing')}
            </div>
          }
        >
          <App key={routeKey} />
        </Suspense>
      </>
    );
  if (!user && !publicPage) return null;
  const titles: Record<string, string> = {
    '/login': t('account.login'),
    '/register': t('account.register'),
    '/forgot-password': t('account.forgot'),
    '/reset-password': t('account.reset'),
    '/verify-email': t('account.verify'),
    '/confirm-email': t('auth.confirmEmail'),
    '/account': t('account.account'),
    '/files': t('account.library'),
  };
  return (
    <>
      {user && <ConversionNotifications key={user.id} userId={user.id} />}
      <div className="account-portal">
        <header className="portal-header">
          <button className="portal-brand" onClick={() => navigate(user ? '/files' : '/login')}>
            △ CAD<span>NATIVE</span>
          </button>
          <div className="portal-header-actions">
            <LocaleSelector />
            {user && (
              <nav>
                <button className="text-link" onClick={() => navigate('/viewer')}>
                  {t('account.viewer')}
                </button>
                <button className="text-link" onClick={() => navigate('/account')}>
                  {user.name}
                </button>
                <button className="button secondary" onClick={() => void logout()}>
                  {t('account.logout')}
                </button>
              </nav>
            )}
          </div>
        </header>
        <main
          className={
            path === '/files'
              ? 'library-page'
              : path === '/account'
                ? 'auth-card account-card'
                : 'auth-card'
          }
        >
          <span className="portal-eyebrow">{t('account.eyebrow')}</span>
          <h1>
            {path === '/login' && twoFactor
              ? t('auth.twoFactor')
              : titles[path] || t('account.login')}
          </h1>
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
          {path === '/files' ? (
            <>
              <p className="portal-muted">{t('account.libraryDescription')}</p>
              <input
                ref={uploadRef}
                type="file"
                className="visually-hidden"
                accept=".dwg,.dxf,.cadview,.json,.svg,.pdf,.dwf,.dwfx"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (files.length && !pending) void upload(files);
                }}
              />
              <FileLibrary
                transfers={Object.values(transfers)}
                onUpload={() => {
                  if (!pending) uploadRef.current?.click();
                }}
              />
            </>
          ) : path === '/login' && twoFactor ? (
            <TwoFactorLogin
              onSignedIn={(account, next) => {
                setUser(account);
                setTwoFactor(false);
                navigate(next);
              }}
              onCancel={() => setTwoFactor(false)}
            />
          ) : path === '/account' && user ? (
            <AccountSettings
              user={user}
              onUser={setUser}
              onSignedOut={(text) => {
                setUser(null);
                navigate('/login');
                setMessage(text);
              }}
            />
          ) : (
            <form key={path} onSubmit={(event) => void submit(event)}>
              {path === '/register' && (
                <label>
                  {t('account.name')}
                  <input name="name" autoComplete="name" maxLength={100} required />
                </label>
              )}
              {path === '/login' && (
                <label>
                  {t('auth.emailOrUsername')}
                  <input name="email" autoComplete="username" maxLength={254} required />
                </label>
              )}
              {['/register', '/forgot-password'].includes(path) && (
                <label>
                  {t('account.email')}
                  <input type="email" name="email" autoComplete="email" maxLength={254} required />
                </label>
              )}
              {!['/forgot-password', '/verify-email', '/confirm-email'].includes(path) && (
                <PasswordField
                  label={t('account.password')}
                  name="password"
                  autoComplete={path === '/login' ? 'current-password' : 'new-password'}
                  minLength={path === '/login' ? 1 : 10}
                />
              )}
              {['/register', '/reset-password'].includes(path) && (
                <PasswordField
                  label={t('account.confirm')}
                  name="confirm"
                  autoComplete="new-password"
                  minLength={10}
                />
              )}
              {path === '/login' && (
                <label className="remember-field">
                  <input type="checkbox" name="remember" /> {t('account.remember')}
                </label>
              )}
              <button className="button primary auth-submit" disabled={pending}>
                {pending ? t('account.processing') : titles[path]}
              </button>
              {['/login', '/register'].includes(path) && <OAuthButtons />}
              <div className="auth-links">
                {path === '/login' ? (
                  <>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => navigate('/register')}
                    >
                      {t('account.register')}
                    </button>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => navigate('/forgot-password')}
                    >
                      {t('account.forgot')}
                    </button>
                  </>
                ) : (
                  <button type="button" className="text-link" onClick={() => navigate('/login')}>
                    {t('account.backLogin')}
                  </button>
                )}
              </div>
            </form>
          )}
        </main>
      </div>
    </>
  );
}
