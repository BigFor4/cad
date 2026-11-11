import type { FormEvent } from 'react';
import { useTranslation } from '../../i18n';
import { postAccount, type Account } from '../../lib/accountClient';
import { useAccountAction } from '../../lib/accountAction';
import { Feedback } from './Feedback';

// Second sign-in step: the server holds the pending sign-in in an HttpOnly cookie for 5 minutes.
export function TwoFactorLogin({
  onSignedIn,
  onCancel,
}: {
  onSignedIn: (user: Account, next: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const { pending, error, message, run } = useAccountAction();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') || '');
    void run('code', async () => {
      const result = await postAccount<{ user: Account; next: string }>('/auth/login-2fa', {
        code,
      });
      onSignedIn(result.user, result.next);
    });
  }
  return (
    <form key="two-factor" onSubmit={submit}>
      <p className="portal-muted">{t('auth.twoFactorPrompt')}</p>
      <Feedback error={error} message={message} />
      <label>
        {t('auth.twoFactorCode')}
        <input
          name="code"
          autoComplete="one-time-code"
          maxLength={20}
          required
          autoFocus
          spellCheck={false}
        />
      </label>
      <button className="button primary auth-submit" disabled={!!pending}>
        {pending ? t('account.processing') : t('auth.verifyCode')}
      </button>
      <div className="auth-links">
        <button type="button" className="text-link" onClick={onCancel}>
          {t('account.backLogin')}
        </button>
      </div>
    </form>
  );
}
