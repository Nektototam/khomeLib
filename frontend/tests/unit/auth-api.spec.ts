import { afterEach, describe, expect, it, vi } from 'vitest';

import { getCurrentUser, loginAccount, registerAccount } from '@/lib/api/auth';

describe('auth api client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the same-origin auth proxy for registration in browser runtime', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: 'user-1',
            username: 'owner',
            is_admin: true,
            is_active: true,
            last_login_at: null,
          },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await registerAccount({ username: 'owner', password: 'supersecret' });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/internal/auth-proxy/auth/register',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: expect.objectContaining({
          Accept: 'application/json',
          'Content-Type': 'application/json',
        }),
      }),
    );
  });

  it('uses the same-origin auth proxy for login and me refresh in browser runtime', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: 'user-1',
              username: 'owner',
              is_admin: true,
              is_active: true,
              last_login_at: null,
            },
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'user-1',
            username: 'owner',
            is_admin: true,
            is_active: true,
            last_login_at: null,
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

    await loginAccount({ username: 'owner', password: 'supersecret' });
    await getCurrentUser();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/internal/auth-proxy/auth/login',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/internal/auth-proxy/auth/me',
      expect.objectContaining({
        cache: 'no-store',
        credentials: 'same-origin',
        headers: expect.objectContaining({
          Accept: 'application/json',
        }),
      }),
    );
  });
});
