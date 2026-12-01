import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/client', () => ({
  getApiBaseUrl: () => 'http://127.0.0.1:8010/api/v1',
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerWarn: vi.fn(),
}));

import { GET, POST } from '@/app/api/internal/content-proxy/[...path]/route';

describe('internal content proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('proxies download-offer requests through the Next same-origin route', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ content_file_id: 'abc', offers: [{ offer_key: 'original' }] }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      ),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/content-proxy/content-files/abc/downloads',
    );

    const response = await GET(request, {
      params: Promise.resolve({ path: ['content-files', 'abc', 'downloads'] }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8010/api/v1/content-files/abc/downloads',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      content_file_id: 'abc',
      offers: [{ offer_key: 'original' }],
    });
  });

  it('proxies export preparation POST bodies unchanged', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ready', export_id: 'exp-1' }), {
        status: 200,
        headers: {
          'content-type': 'application/json',
        },
      }),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/content-proxy/content-files/abc/exports',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          target_format: 'epub',
          delivery_profile: 'universal-epub',
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ path: ['content-files', 'abc', 'exports'] }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8010/api/v1/content-files/abc/exports',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          target_format: 'epub',
          delivery_profile: 'universal-epub',
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      status: 'ready',
      export_id: 'exp-1',
    });
  });

  it('rejects traversal segments and cross-origin mutations', async () => {
    const traversal = await GET(
      new NextRequest(
        'http://localhost:3000/api/internal/content-proxy/content-files/../downloads',
      ),
      { params: Promise.resolve({ path: ['content-files', '..', 'downloads'] }) },
    );
    expect(traversal.status).toBe(404);

    const crossOrigin = await POST(
      new NextRequest(
        'http://localhost:3000/api/internal/content-proxy/content-files/abc/exports',
        {
          method: 'POST',
          headers: {
            origin: 'https://evil.example',
            host: 'localhost:3000',
          },
          body: '{}',
        },
      ),
      { params: Promise.resolve({ path: ['content-files', 'abc', 'exports'] }) },
    );
    expect(crossOrigin.status).toBe(403);
  });
});
