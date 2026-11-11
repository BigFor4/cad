import { useState } from 'react';
import { useTranslation } from '../i18n';

// One account-settings action at a time per section, with its own error and success message.
export function useAccountAction() {
  const { t } = useTranslation();
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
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
  return { pending, error, message, setMessage, run };
}

// "Chrome · Windows" from a User-Agent string; empty when nothing is recognised.
export function describeAgent(agent: string) {
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\//.test(agent)
      ? 'Opera'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : /Chrome\//.test(agent)
          ? 'Chrome'
          : /Safari\//.test(agent)
            ? 'Safari'
            : '';
  const system = /Windows/.test(agent)
    ? 'Windows'
    : /iPhone|iPad/.test(agent)
      ? 'iOS'
      : /Mac OS X/.test(agent)
        ? 'macOS'
        : /Android/.test(agent)
          ? 'Android'
          : /Linux/.test(agent)
            ? 'Linux'
            : '';
  return [browser, system].filter(Boolean).join(' · ');
}

export function groupedKey(secret: string) {
  return (secret.match(/.{1,4}/g) || []).join(' ');
}
