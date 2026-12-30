export const SSO_STATE_STORAGE_KEY = 'aristotle_sso_state';
export const SSO_RETURN_TO_STORAGE_KEY = 'aristotle_sso_return_to';

function sanitizeReturnTo(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  return trimmed;
}

export function createSsoState(returnTo?: string | null): string {
  const value =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    sessionStorage.setItem(SSO_STATE_STORAGE_KEY, value);
    const safeReturnTo = sanitizeReturnTo(returnTo);
    if (safeReturnTo) {
      sessionStorage.setItem(SSO_RETURN_TO_STORAGE_KEY, safeReturnTo);
    } else {
      sessionStorage.removeItem(SSO_RETURN_TO_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
  return value;
}

export function consumeSsoState(): string | null {
  try {
    const value = sessionStorage.getItem(SSO_STATE_STORAGE_KEY);
    sessionStorage.removeItem(SSO_STATE_STORAGE_KEY);
    return value;
  } catch {
    return null;
  }
}

export function consumeSsoReturnTo(): string | null {
  try {
    const value = sessionStorage.getItem(SSO_RETURN_TO_STORAGE_KEY);
    sessionStorage.removeItem(SSO_RETURN_TO_STORAGE_KEY);
    return sanitizeReturnTo(value);
  } catch {
    return null;
  }
}

export function clearSsoState(): void {
  try {
    sessionStorage.removeItem(SSO_STATE_STORAGE_KEY);
    sessionStorage.removeItem(SSO_RETURN_TO_STORAGE_KEY);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function buildPaspartoAuthorizeUrl(
  paspartoWebUrl: string,
  callbackOrigin: string,
  state: string,
): string {
  const base = paspartoWebUrl.replace(/\/+$/, '');
  const callback = `${callbackOrigin.replace(/\/+$/, '')}/auth/sso`;
  const params = new URLSearchParams({
    app: 'aristotle',
    redirect_uri: callback,
    state,
  });
  return `${base}/sso/authorize?${params.toString()}`;
}
