'use client';

export function resolvePostAuthDestination(returnTo: string | null, isAdmin: boolean): string {
  if (returnTo) {
    return returnTo;
  }

  return isAdmin ? '/admin' : '/me';
}

export function navigateAfterAuth(destination: string): void {
  globalThis.location.assign(destination);
}
