import {
  ApiError,
  fetchApi,
  fetchApiByUrl,
  fetchAuthenticatedApi,
  fetchAuthenticatedApiByUrl,
} from '@/lib/api/client';
import type { AuthSessionResponse, UserSummary } from '@/lib/types/auth';

type AuthCredentials = {
  username: string;
  password: string;
};

function isBrowserRuntime(): boolean {
  return typeof window !== 'undefined';
}

function getAuthProxyUrl(path: string): string {
  return `/api/internal/auth-proxy${path}`;
}

async function fetchAuthApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchApiByUrl<T>(getAuthProxyUrl(path), {
      ...init,
      credentials: init?.credentials ?? 'same-origin',
      headers: {
        ...(init?.headers ?? {}),
      },
    });
  }

  return fetchApi<T>(path, init);
}

async function fetchSessionAuthApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchAuthenticatedApiByUrl<T>(getAuthProxyUrl(path), {
      ...init,
      credentials: init?.credentials ?? 'same-origin',
      headers: {
        ...(init?.headers ?? {}),
      },
    });
  }

  return fetchAuthenticatedApi<T>(path, init);
}

export async function registerAccount(payload: AuthCredentials): Promise<AuthSessionResponse> {
  return fetchAuthApi<AuthSessionResponse>('/auth/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function loginAccount(payload: AuthCredentials): Promise<AuthSessionResponse> {
  return fetchAuthApi<AuthSessionResponse>('/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function exchangeSsoCode(code: string): Promise<AuthSessionResponse> {
  return fetchAuthApi<AuthSessionResponse>('/auth/sso/exchange', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code }),
  });
}

export async function logoutAccount(): Promise<void> {
  await fetchAuthApi<void>('/auth/logout', {
    method: 'POST',
  });
}

export async function getCurrentUser(): Promise<UserSummary | null> {
  try {
    return await fetchSessionAuthApi<UserSummary>('/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}
