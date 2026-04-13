'use client';

import { getCurrentUser } from '@/lib/api/auth';

const POST_AUTH_SESSION_WAIT_MS = 75;
const POST_AUTH_SESSION_MAX_ATTEMPTS = 5;

export function resolvePostAuthDestination(returnTo: string | null, isAdmin: boolean): string {
  if (returnTo) {
    return returnTo;
  }

  return isAdmin ? '/admin' : '/me';
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

export async function waitForAuthenticatedSession(
  checkCurrentUser: typeof getCurrentUser = getCurrentUser,
  {
    maxAttempts = POST_AUTH_SESSION_MAX_ATTEMPTS,
    waitMs = POST_AUTH_SESSION_WAIT_MS,
  }: {
    maxAttempts?: number;
    waitMs?: number;
  } = {},
): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const user = await checkCurrentUser();
    if (user) {
      return;
    }

    if (attempt < maxAttempts) {
      await delay(waitMs);
    }
  }

  throw new Error(
    'Логин принят, но браузер не подтвердил сессию. Обновите страницу и попробуйте снова.',
  );
}

export function navigateAfterAuth(destination: string): void {
  globalThis.location.assign(destination);
}
