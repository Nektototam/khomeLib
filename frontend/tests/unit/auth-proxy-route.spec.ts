import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/client', () => ({
  getApiBaseUrl: () => 'http://127.0.0.1:8010/api/v1',
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerWarn: vi.fn(),
}));

import { POST } from '@/app/api/internal/auth-proxy/[...path]/route';

describe('internal auth proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves empty 204 logout responses without converting them into 502 errors', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, {
        status: 204,
        headers: {
          'set-cookie': 'khomelib_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
        },
      }),
    );

    const request = new NextRequest('http://localhost:3000/api/internal/auth-proxy/auth/logout', {
      method: 'POST',
      headers: {
        cookie: 'khomelib_session=token-123',
      },
    });

    const response = await POST(request, {
      params: Promise.resolve({ path: ['auth', 'logout'] }),
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain('khomelib_session=;');
    await expect(response.text()).resolves.toBe('');
  });
});
