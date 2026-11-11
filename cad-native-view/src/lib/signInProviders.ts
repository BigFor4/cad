import { useEffect, useState } from 'react';
import { accountRequest, type SignInProvider } from './accountClient';

// Providers come from the server: a button appears only when its credentials are configured.
export function useSignInProviders() {
  const [providers, setProviders] = useState<SignInProvider[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void accountRequest<{ providers: SignInProvider[] }>('/auth/providers', {
      signal: controller.signal,
    })
      .then((result) => setProviders(result.providers))
      .catch(() => {
        if (!controller.signal.aborted) setProviders([]);
      });
    return () => controller.abort();
  }, []);
  return providers;
}
