import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DELETE, GET, POST } from '@/app/api/internal/tts-proxy/[...path]/route';

describe('internal tts proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects disallowed paths and traversal attempts', async () => {
    const request = new NextRequest('http://localhost:3000/api/internal/tts-proxy/admin/users');
    const response = await GET(request, {
      params: Promise.resolve({ path: ['admin', 'users'] }),
    });
    expect(response.status).toBe(404);
  });

  it('rejects cross-origin mutating requests', async () => {
    const request = new NextRequest(
      'http://localhost:3000/api/internal/tts-proxy/content-items/item-1/tts',
      {
        method: 'DELETE',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
        },
      },
    );
    const response = await DELETE(request, {
      params: Promise.resolve({ path: ['content-items', 'item-1', 'tts'] }),
    });
    expect(response.status).toBe(403);
  });

  it('streams audio responses with Range and 206 Partial Content headers preserved', async () => {
    const chunk = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(chunk, {
        status: 206,
        headers: {
          'content-type': 'audio/mp4',
          'content-range': 'bytes 0-7/1024',
          'accept-ranges': 'bytes',
          'content-length': '8',
          'cache-control': 'private, max-age=86400',
        },
      }),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/tts-proxy/content-items/item-1/tts/chapters/0/audio?voice_id=ru-RU-Chirp3-HD-Aoede',
      {
        headers: {
          range: 'bytes=0-7',
          cookie: 'khomelib_session=abc',
        },
      },
    );

    const response = await GET(request, {
      params: Promise.resolve({
        path: ['content-items', 'item-1', 'tts', 'chapters', '0', 'audio'],
      }),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0];
    const forwardedHeaders = init?.headers as Headers;
    expect(forwardedHeaders.get('Range')).toBe('bytes=0-7');
    expect(forwardedHeaders.get('Cookie')).toBe('khomelib_session=abc');

    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 0-7/1024');
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('content-type')).toBe('audio/mp4');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(chunk);
  });

  it('proxies prepare POST requests', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ready', cached: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/tts-proxy/content-items/item-1/tts/chapters/0/prepare',
      {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ allow_over_quota: false }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({
        path: ['content-items', 'item-1', 'tts', 'chapters', '0', 'prepare'],
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ready', cached: true });
  });

  it('proxies locate POST requests', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          content_item_id: 'item-1',
          chapter_idx: 2,
          paragraph_idx: 4,
          chapter_fraction: 0.35,
          match_strategy: 'excerpt',
        }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        },
      ),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/tts-proxy/content-items/item-1/tts/locate',
      {
        method: 'POST',
        headers: {
          origin: 'http://localhost:3000',
          host: 'localhost:3000',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ excerpt: 'тестовый фрагмент', fraction: 0.4 }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({
        path: ['content-items', 'item-1', 'tts', 'locate'],
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      chapter_idx: 2,
      paragraph_idx: 4,
      match_strategy: 'excerpt',
    });
  });
});
