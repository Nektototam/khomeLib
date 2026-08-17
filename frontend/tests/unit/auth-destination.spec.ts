import { describe, expect, it } from 'vitest';

import { resolvePostAuthDestination } from '@/lib/auth-destination';

describe('resolvePostAuthDestination', () => {
  it('sends ordinary readers to chat after login', () => {
    expect(resolvePostAuthDestination(null, false)).toBe('/');
  });

  it('sends admins to the operator console when no return_to is set', () => {
    expect(resolvePostAuthDestination(null, true)).toBe('/admin');
  });

  it('honours a safe internal return_to over the default', () => {
    expect(resolvePostAuthDestination('/catalog', false)).toBe('/catalog');
    expect(resolvePostAuthDestination('/me', true)).toBe('/me');
  });

  it('ignores open-redirect payloads', () => {
    expect(resolvePostAuthDestination('https://evil.example', false)).toBe('/');
    expect(resolvePostAuthDestination('//evil.example', true)).toBe('/admin');
  });
});
