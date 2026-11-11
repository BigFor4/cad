import type { FormEvent } from 'react';
import { useTranslation } from '../../i18n';
import { postAccount, type Account } from '../../lib/accountClient';
import { useAccountAction } from '../../lib/accountAction';
import { PasswordField } from '../PasswordField';
import { Feedback } from './Feedback';

// The address changes only after the link mailed to the new address is opened.
export function ChangeEmailSection({ user }: { user: Account }) {
  const { t } = useTranslation();
  const { pending, error, message, setMessage, run } = useAccountAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const form = new FormData(target);
    void run('email', async () => {
      const result = await postAccount<{ pendingEmail: string }>('/auth/change-email', {
        email: form.get('email'),
        password: form.get('password') || undefined,
      });
      target.reset();
      setMessage(t('auth.emailChangePending', { email: result.pendingEmail }));
    });
  }
  return (
    <section aria-labelledby="account-email">
      <h2 id="account-email">{t('auth.changeEmail')}</h2>
      <p className="portal-muted">{t('auth.changeEmailHint')}</p>
      <Feedback error={error} message={message} />
      <form onSubmit={submit}>
        <label>
          {t('auth.newEmail')}
          <input type="email" name="email" autoComplete="email" maxLength={254} required />
        </label>
        {user.hasPassword && (
          <PasswordField
            label={t('account.currentPassword')}
            name="password"
            autoComplete="current-password"
          />
        )}
        <button className="button primary auth-submit" disabled={!!pending}>
          {pending ? t('account.processing') : t('auth.changeEmail')}
        </button>
      </form>
    </section>
  );
}
