import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { getCurrentSessionUserMock } = vi.hoisted(() => ({
  getCurrentSessionUserMock: vi.fn(),
}));

vi.mock('@/lib/api/client', () => ({
  getApiBaseUrl: () => 'http://127.0.0.1:8010/api/v1',
}));

vi.mock('@/lib/server/session', () => ({
  getCurrentSessionUser: getCurrentSessionUserMock,
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerWarn: vi.fn(),
}));

import { DELETE, GET, POST } from '@/app/api/internal/admin-proxy/[...path]/route';

describe('internal admin proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('rejects unauthenticated callers with 401 before calling upstream', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    getCurrentSessionUserMock.mockResolvedValue(null);

    const request = new NextRequest(
      'http://localhost:3000/api/internal/admin-proxy/admin/users',
      { method: 'GET' },
    );

    const response = await GET(request, {
      params: Promise.resolve({ path: ['admin', 'users'] }),
    });

    expect(response.status).toBe(401);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('rejects non-admin users with 403 before calling upstream', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    getCurrentSessionUserMock.mockResolvedValue({
      id: 'user-1',
      username: 'reader',
      is_admin: false,
      is_active: true,
      last_login_at: null,
    });

    const request = new NextRequest(
      'http://localhost:3000/api/internal/admin-proxy/admin/users',
      { method: 'GET' },
    );

    const response = await GET(request, {
      params: Promise.resolve({ path: ['admin', 'users'] }),
    });

    expect(response.status).toBe(403);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('preserves empty 204 delete responses for admin sessions without injecting Basic auth', async () => {
    getCurrentSessionUserMock.mockResolvedValue({
      id: 'admin-1',
      username: 'owner',
      is_admin: true,
      is_active: true,
      last_login_at: null,
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, {
        status: 204,
      }),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/admin-proxy/admin/scan-jobs/job-1',
      {
        method: 'DELETE',
        headers: {
          cookie: 'khomelib_session=token-123',
        },
      },
    );

    const response = await DELETE(request, {
      params: Promise.resolve({ path: ['admin', 'scan-jobs', 'job-1'] }),
    });

    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe('');
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Headers).get('Authorization')).toBeNull();
    expect((init.headers as Headers).get('Cookie')).toBe('khomelib_session=token-123');
  });

  it('rejects path traversal segments and cross-origin mutations', async () => {
    getCurrentSessionUserMock.mockResolvedValue({
      id: 'admin-1',
      username: 'owner',
      is_admin: true,
      is_active: true,
      last_login_at: null,
    });

    const traversalRequest = new NextRequest(
      'http://localhost:3000/api/internal/admin-proxy/admin/users/..',
      { method: 'GET' },
    );
    const traversalResponse = await GET(traversalRequest, {
      params: Promise.resolve({ path: ['admin', 'users', '..'] }),
    });
    expect(traversalResponse.status).toBe(404);

    const crossOriginRequest = new NextRequest(
      'http://localhost:3000/api/internal/admin-proxy/admin/eval/conversational',
      {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
        },
      },
    );
    const crossOriginResponse = await POST(crossOriginRequest, {
      params: Promise.resolve({ path: ['admin', 'eval', 'conversational'] }),
    });
    expect(crossOriginResponse.status).toBe(403);
  });
});
