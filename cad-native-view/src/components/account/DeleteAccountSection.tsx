import type { FormEvent } from 'react';
import { useTranslation } from '../../i18n';
import { postAccount, type Account } from '../../lib/accountClient';
import { useAccountAction } from '../../lib/accountAction';
import { PasswordField } from '../PasswordField';
import { Feedback } from './Feedback';

// Permanent: the server removes the account, its sessions and every drawing it owns.
export function DeleteAccountSection({
  user,
  onSignedOut,
}: {
  user: Account;
  onSignedOut: (message: string) => void;
}) {
  const { t } = useTranslation();
  const { pending, error, message, run } = useAccountAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run('delete', async () => {
      await postAccount('/auth/delete-account', {
        password: form.get('password') || undefined,
        confirm: form.get('confirm') || undefined,
        code: form.get('code') || undefined,
      });
      onSignedOut(t('auth.accountDeleted'));
    });
  }
  return (
    <section aria-labelledby="account-delete" className="danger-zone">
      <h2 id="account-delete">{t('auth.deleteAccount')}</h2>
      <p className="portal-muted">{t('auth.deleteHint')}</p>
      <Feedback error={error} message={message} />
      <form onSubmit={submit}>
        {user.hasPassword ? (
          <PasswordField
            label={t('account.currentPassword')}
            name="password"
            autoComplete="current-password"
          />
        ) : (
          <label>
            {t('auth.deleteConfirmEmail', { email: user.email })}
            <input name="confirm" autoComplete="off" maxLength={254} required />
          </label>
        )}
        {user.twoFactor && (
          <label>
            {t('auth.twoFactorCode')}
            <input name="code" autoComplete="one-time-code" maxLength={20} required />
          </label>
        )}
        <button className="button danger auth-submit" disabled={!!pending}>
          {pending ? t('account.processing') : t('auth.deleteButton')}
        </button>
      </form>
    </section>
  );
}
