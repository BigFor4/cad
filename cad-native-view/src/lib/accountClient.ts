import type { NativeSourceFormat } from '../types/converter';
import { i18n } from '../i18n';
import { stopJobEvents } from './jobEvents';

const errorKeys: Record<string, string> = {
  EMAIL_EXISTS: 'emailExists',
  INVALID_EMAIL: 'invalidEmail',
  INVALID_PASSWORD: 'invalidPassword',
  INVALID_CREDENTIALS: 'invalidCredentials',
  INVALID_TOKEN: 'invalidToken',
  RATE_LIMITED: 'rateLimited',
  EMAIL_UNAVAILABLE: 'emailUnavailable',
  UNAUTHORIZED: 'unauthorized',
  CSRF_REJECTED: 'csrf',
  NOT_FOUND: 'notFound',
  SIZE_MISMATCH: 'sizeMismatch',
  INVALID_NAME: 'invalidName',
  SOURCE_NOT_READY: 'sourceNotReady',
  SOURCE_FORMAT_MISMATCH: 'uploadError',
};
export function localizedError(code: string): string {
  const key = errorKeys[code];
  if (key) return i18n.t(`account.${key}`);
  if (i18n.exists(`error.${code}`)) return i18n.t(`error.${code}`);
  return i18n.t('account.genericError');
}

export interface AccountIdentity {
  provider: string;
  email?: string | null;
  linkedAt?: string;
}
export interface Account {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  username?: string | null;
  hasPassword?: boolean;
  identities?: AccountIdentity[];
  twoFactor?: boolean;
  recoveryCodesLeft?: number;
}
export interface SignInProvider {
  id: string;
  label: string;
  /** False when the server has no credentials for it: the button is shown greyed out. */
  enabled: boolean;
}
export interface AccountSession {
  id: string;
  current: boolean;
  userAgent: string;
  createdAt?: string | null;
  lastSeenAt?: string | null;
  expiresAt: string;
}
export interface StoredDrawing {
  id: string;
  filename: string;
  bytes: number;
  formatForm: NativeSourceFormat;
  status: string;
  createdAt: string;
  updatedAt?: string;
  currentJobId?: string;
  sourceVersionId?: string;
  fileId?: string;
  activeVersionId?: string;
  versionNumber?: number;
  versionCount?: number;
  uploadedBy?: string;
}
export const apiBase = (import.meta.env.VITE_CAD_CONVERTER_URL || '/cad-api').replace(/\/+$/, '');
export async function accountRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiBase + path, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CAD-Request': '1', ...init.headers },
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error(i18n.t('account.genericError'));
  }
  const data = await response.json().catch(() => {
    throw new Error(i18n.t('account.genericError'));
  });
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('cad-session-expired'));
    if (data.error?.code === 'WORKSPACE_CONFLICT' || data.error?.code === 'WORKSPACE_BASE_CHANGED')
      throw new Error(data.error.message);
    throw new Error(localizedError(data.error?.code || ''));
  }
  if (path === '/auth/logout') stopJobEvents();
  return data as T;
}
export function postAccount<T>(path: string, body: unknown = {}): Promise<T> {
  return accountRequest<T>(path, { method: 'POST', body: JSON.stringify(body) });
}
// A full-page navigation: the provider's consent screen and the callback are server redirects.
export function oauthStartUrl(provider: string, mode: 'login' | 'link', next?: string) {
  const query = new URLSearchParams({
    mode,
    origin: window.location.origin,
    ...(next ? { next } : {}),
  });
  return `${apiBase}/auth/oauth/${encodeURIComponent(provider)}/start?${query}`;
}
export function navigate(path: string) {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
export const statusLabels: Record<string, string> = {
  uploading: 'account.uploading',
  verifying: 'account.verifying',
  uploaded: 'account.uploaded',
  queued: 'account.queued',
  converting: 'account.converting',
  ready: 'account.ready',
  failed: 'account.failed',
};
