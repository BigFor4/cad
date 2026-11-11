import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../i18n';
import { accountRequest, postAccount, type AccountSession } from '../../lib/accountClient';
import { describeAgent, useAccountAction } from '../../lib/accountAction';
import { Feedback } from './Feedback';

// Every browser signed in to this account; any of them can be signed out from here.
export function SessionsSection({ onSignedOut }: { onSignedOut: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const { pending, error, message, setMessage, run } = useAccountAction();
  const [items, setItems] = useState<AccountSession[] | null>(null);
  const load = useCallback(
    (signal?: AbortSignal) =>
      accountRequest<{ items: AccountSession[] }>('/auth/sessions', { signal }).then((result) =>
        setItems(result.items),
      ),
    [],
  );
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(() => {
      if (!controller.signal.aborted) setItems([]);
    });
    return () => controller.abort();
  }, [load]);
  const when = (value?: string | null) =>
    value ? new Date(value).toLocaleString(i18n.language) : '—';
  return (
    <section aria-labelledby="account-sessions">
      <h2 id="account-sessions">{t('auth.sessions')}</h2>
      <p className="portal-muted">{t('auth.sessionsHint')}</p>
      <Feedback error={error} message={message} />
      <ul className="session-list">
        {(items || []).map((session) => (
          <li key={session.id}>
            <div>
              <strong>{describeAgent(session.userAgent) || t('auth.unknownDevice')}</strong>
              {session.current && <span className="session-badge">{t('auth.thisDevice')}</span>}
              <span className="method-state">
                {t('auth.lastActive', { time: when(session.lastSeenAt) })} ·{' '}
                {t('auth.signedInAt', { time: when(session.createdAt) })}
              </span>
            </div>
            <button
              type="button"
              className="button secondary"
              disabled={!!pending}
              onClick={() =>
                void run(session.id, async () => {
                  await postAccount('/auth/revoke-session', { id: session.id });
                  if (session.current) return onSignedOut(t('auth.sessionSignedOut'));
                  setMessage(t('auth.sessionSignedOut'));
                  await load();
                })
              }
            >
              {t('auth.signOutSession')}
            </button>
          </li>
        ))}
      </ul>
      {items && items.length > 1 && (
        <button
          type="button"
          className="button secondary auth-submit"
          disabled={!!pending}
          onClick={() =>
            void run('others', async () => {
              const result = await postAccount<{ revoked: number }>('/auth/revoke-other-sessions');
              setMessage(t('auth.othersSignedOut', { count: result.revoked }));
              await load();
            })
          }
        >
          {t('auth.signOutOthers')}
        </button>
      )}
    </section>
  );
}
