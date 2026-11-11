import { useState, type FormEvent } from 'react';
import { useTranslation } from '../../i18n';
import { postAccount, type Account } from '../../lib/accountClient';
import { groupedKey, useAccountAction } from '../../lib/accountAction';
import { Feedback } from './Feedback';
import { QrCode } from './QrCode';

type Setup = { secret: string; uri: string };
type WithCodes = { user: Account; recoveryCodes: string[] };

function CodeInput({ label }: { label: string }) {
  return (
    <label>
      {label}
      <input
        name="code"
        inputMode="text"
        autoComplete="one-time-code"
        maxLength={20}
        required
        spellCheck={false}
      />
    </label>
  );
}

// Authenticator app codes (TOTP) with one-time recovery codes.
export function TwoFactorSection({
  user,
  onUser,
}: {
  user: Account;
  onUser: (user: Account) => void;
}) {
  const { t } = useTranslation();
  const { pending, error, message, setMessage, run } = useAccountAction();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'' | 'disable' | 'regenerate'>('');
  const code = (event: FormEvent<HTMLFormElement>) =>
    String(new FormData(event.currentTarget).get('code') || '');
  function enable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = code(event);
    void run('enable', async () => {
      const result = await postAccount<WithCodes>('/auth/2fa-enable', { code: value });
      onUser(result.user);
      setSetup(null);
      setCodes(result.recoveryCodes);
      setMessage(t('auth.twoFactorEnabled'));
    });
  }
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = code(event);
    void run(mode, async () => {
      if (mode === 'disable') {
        onUser(await postAccount<Account>('/auth/2fa-disable', { code: value }));
        setMessage(t('auth.twoFactorDisabled'));
      } else {
        const result = await postAccount<WithCodes>('/auth/2fa-recovery-codes', { code: value });
        onUser(result.user);
        setCodes(result.recoveryCodes);
      }
      setMode('');
    });
  }
  function download(values: string[]) {
    const url = URL.createObjectURL(
      new Blob(
        [`CAD Native — ${t('auth.recoveryCodes')}\n${user.email}\n\n${values.join('\n')}\n`],
        {
          type: 'text/plain',
        },
      ),
    );
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: 'cad-native-recovery-codes.txt',
    });
    link.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section aria-labelledby="account-2fa">
      <h2 id="account-2fa">{t('auth.twoFactor')}</h2>
      <Feedback error={error} message={message} />
      {codes ? (
        <div className="recovery-codes">
          <strong>{t('auth.recoveryCodes')}</strong>
          <p className="portal-muted">{t('auth.recoveryCodesHint')}</p>
          <ol>
            {codes.map((value) => (
              <li key={value}>
                <code>{value}</code>
              </li>
            ))}
          </ol>
          <div className="settings-actions">
            <button
              type="button"
              className="button secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(codes.join('\n'))
                  .then(() => setMessage(t('auth.codesCopied')))
              }
            >
              {t('auth.copyCodes')}
            </button>
            <button type="button" className="button secondary" onClick={() => download(codes)}>
              {t('auth.downloadCodes')}
            </button>
            <button type="button" className="button primary" onClick={() => setCodes(null)}>
              {t('auth.done')}
            </button>
          </div>
        </div>
      ) : !user.twoFactor ? (
        setup ? (
          <form onSubmit={enable}>
            <p className="portal-muted">{t('auth.twoFactorSetupHint')}</p>
            <div className="two-factor-setup">
              <QrCode value={setup.uri} label={t('auth.qrLabel')} />
              <div className="setup-key">
                <span>{t('auth.setupKey')}</span>
                <code>{groupedKey(setup.secret)}</code>
                <a className="text-link" href={setup.uri}>
                  {t('auth.openInApp')}
                </a>
              </div>
            </div>
            <CodeInput label={t('auth.twoFactorCode')} />
            <div className="settings-actions">
              <button className="button primary" disabled={!!pending}>
                {pending ? t('account.processing') : t('auth.twoFactorEnable')}
              </button>
              <button type="button" className="button secondary" onClick={() => setSetup(null)}>
                {t('auth.cancel')}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="portal-muted">{t('auth.twoFactorOff')}</p>
            <button
              type="button"
              className="button primary auth-submit"
              disabled={!!pending}
              onClick={() =>
                void run('setup', async () => setSetup(await postAccount<Setup>('/auth/2fa-setup')))
              }
            >
              {t('auth.twoFactorStart')}
            </button>
          </>
        )
      ) : (
        <>
          <p className="portal-muted">
            {t('auth.twoFactorOn', { count: user.recoveryCodesLeft ?? 0 })}
          </p>
          {mode ? (
            <form key={mode} onSubmit={confirm}>
              <p className="portal-muted">
                {mode === 'disable' ? t('auth.twoFactorDisableHint') : t('auth.regenerateHint')}
              </p>
              <CodeInput label={t('auth.twoFactorCode')} />
              <div className="settings-actions">
                <button
                  className={`button ${mode === 'disable' ? 'danger' : 'primary'}`}
                  disabled={!!pending}
                >
                  {pending
                    ? t('account.processing')
                    : mode === 'disable'
                      ? t('auth.twoFactorDisable')
                      : t('auth.regenerateCodes')}
                </button>
                <button type="button" className="button secondary" onClick={() => setMode('')}>
                  {t('auth.cancel')}
                </button>
              </div>
            </form>
          ) : (
            <div className="settings-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setMode('regenerate')}
              >
                {t('auth.regenerateCodes')}
              </button>
              <button type="button" className="button secondary" onClick={() => setMode('disable')}>
                {t('auth.twoFactorDisable')}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
