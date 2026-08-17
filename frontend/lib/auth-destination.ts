function isSafeInternalPath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\');
}

export function resolvePostAuthDestination(returnTo: string | null, isAdmin: boolean): string {
  if (returnTo && isSafeInternalPath(returnTo)) {
    return returnTo;
  }

  return isAdmin ? '/admin' : '/';
}
