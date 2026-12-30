import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/client', () => ({
  getApiBaseUrl: () => 'http://127.0.0.1:8010/api/v1',
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerWarn: vi.fn(),
}));

import { DELETE, GET, POST, PUT } from '@/app/api/internal/auth-proxy/[...path]/route';

describe('internal auth proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('persists login session cookies using the response cookies API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: 'user-1',
            username: 'reader',
            is_admin: false,
            is_active: true,
            last_login_at: null,
          },
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie':
              'khomelib_session=token-123; Max-Age=3600; Path=/; HttpOnly; SameSite=Lax',
          },
        },
      ),
    );

    const request = new NextRequest('http://localhost:3000/api/internal/auth-proxy/auth/login', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({ username: 'reader', password: 'supersecret' }),
    });

    const response = await POST(request, {
      params: Promise.resolve({ path: ['auth', 'login'] }),
    });

    expect(response.status).toBe(200);
    expect(response.cookies.get('khomelib_session')?.value).toBe('token-123');
    expect(response.headers.get('set-cookie')).toContain('khomelib_session=token-123');
    await expect(response.json()).resolves.toEqual({
      user: {
        id: 'user-1',
        username: 'reader',
        is_admin: false,
        is_active: true,
        last_login_at: null,
      },
    });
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

  it('proxies notes, selection, and lyceum-trail endpoints', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => new Response(JSON.stringify({ items: [] }), { status: 200 }));

    await GET(new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/notes'), {
      params: Promise.resolve({ path: ['me', 'notes'] }),
    });
    await DELETE(
      new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/notes/note-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ path: ['me', 'notes', 'note-1'] }) },
    );
    await GET(new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/selection'), {
      params: Promise.resolve({ path: ['me', 'selection'] }),
    });
    await DELETE(
      new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/selection/sel-1', {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ path: ['me', 'selection', 'sel-1'] }) },
    );
    await GET(new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/lyceum-trail'), {
      params: Promise.resolve({ path: ['me', 'lyceum-trail'] }),
    });
    await POST(
      new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/lyceum-trail/entries', {
        method: 'POST',
        body: '{}',
      }),
      { params: Promise.resolve({ path: ['me', 'lyceum-trail', 'entries'] }) },
    );
    await PUT(
      new NextRequest(
        'http://localhost:3000/api/internal/auth-proxy/me/lyceum-trail/entries/entry-1/saved',
        { method: 'PUT' },
      ),
      { params: Promise.resolve({ path: ['me', 'lyceum-trail', 'entries', 'entry-1', 'saved'] }) },
    );

    expect(fetchSpy).toHaveBeenCalledTimes(7);
  });

  it('rejects traversal segments, injected query chars, and cross-origin mutations', async () => {
    const traversal = await GET(
      new NextRequest(
        'http://localhost:3000/api/internal/auth-proxy/me/content-items/../reader-state',
      ),
      { params: Promise.resolve({ path: ['me', 'content-items', '..', 'reader-state'] }) },
    );
    expect(traversal.status).toBe(404);

    const injected = await GET(
      new NextRequest(
        'http://localhost:3000/api/internal/auth-proxy/me/notes/note-1?injected=1',
      ),
      { params: Promise.resolve({ path: ['me', 'notes', 'note-1?injected=1'] }) },
    );
    expect(injected.status).toBe(404);

    const crossOrigin = await POST(
      new NextRequest('http://localhost:3000/api/internal/auth-proxy/me/notes', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ path: ['me', 'notes'] }) },
    );
    expect(crossOrigin.status).toBe(403);
  });

  it('proxies POST auth/sso/exchange and forwards session cookies', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          user: {
            id: 'user-sso-1',
            username: 'owner',
            is_admin: true,
            is_active: true,
            last_login_at: null,
          },
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'set-cookie':
              'khomelib_session=sso-token-456; Max-Age=3600; Path=/; HttpOnly; SameSite=Lax',
          },
        },
      ),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/auth-proxy/auth/sso/exchange',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ code: 'valid-sso-code-123456' }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ path: ['auth', 'sso', 'exchange'] }),
    });

    expect(response.status).toBe(200);
    expect(response.cookies.get('khomelib_session')?.value).toBe('sso-token-456');
  });
});
