import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { ApiError, fetchApiByUrl, getApiBaseUrl } from '@/lib/api/client';
import type { UserSummary } from '@/lib/types/auth';

export const SESSION_COOKIE_NAME = 'khomelib_session';

export async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function buildBackendCookieHeader(): Promise<string | undefined> {
  const sessionToken = await getSessionToken();
  return sessionToken ? `${SESSION_COOKIE_NAME}=${sessionToken}` : undefined;
}

export async function fetchApiWithSession<T>(path: string, init?: RequestInit): Promise<T> {
  const cookieHeader = await buildBackendCookieHeader();

  return fetchApiByUrl<T>(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...(init?.headers ?? {}),
    },
  });
}

export async function getCurrentSessionUser(): Promise<UserSummary | null> {
  try {
    return await fetchApiWithSession<UserSummary>('/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

function buildLoginHref(returnTo?: string): string {
  if (!returnTo) {
    return '/login';
  }

  const searchParams = new URLSearchParams({ return_to: returnTo });
  return `/login?${searchParams.toString()}`;
}

export async function requireAuthenticatedUser(returnTo?: string): Promise<UserSummary> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect(buildLoginHref(returnTo));
  }
  return user;
}

export async function requireAdminUser(returnTo: string = '/admin'): Promise<UserSummary> {
  const user = await requireAuthenticatedUser(returnTo);
  if (!user.is_admin) {
    redirect('/');
  }
  return user;
}
