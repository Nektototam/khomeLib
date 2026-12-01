import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/client', () => ({
  getApiBaseUrl: () => 'http://127.0.0.1:8010/api/v1',
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerWarn: vi.fn(),
}));

import { DELETE, GET, POST } from '@/app/api/internal/ai-proxy/[...path]/route';

describe('internal AI proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('proxies content-item AI chat requests through the same-origin route', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          session_id: 'session-1',
          message_id: 'message-1',
          role: 'assistant',
          content: 'Ликей готов к разговору.',
          sources: [],
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      ),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/ai-proxy/ai/chat/content-items/item-1',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          message: 'Сформулируй главный тезис.',
          session_id: 'session-1',
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ path: ['ai', 'chat', 'content-items', 'item-1'] }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8010/api/v1/ai/chat/content-items/item-1',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          message: 'Сформулируй главный тезис.',
          session_id: 'session-1',
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      session_id: 'session-1',
      message_id: 'message-1',
      role: 'assistant',
      content: 'Ликей готов к разговору.',
      sources: [],
    });
  });

  it('proxies conversation list GET requests without a body', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/ai-proxy/ai/conversations?limit=20&offset=0',
      { method: 'GET' },
    );

    const response = await GET(request, {
      params: Promise.resolve({ path: ['ai', 'conversations'] }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8010/api/v1/ai/conversations?limit=20&offset=0',
      expect.objectContaining({ method: 'GET', body: undefined }),
    );
    expect(response.status).toBe(200);
  });

  it('proxies conversation DELETE requests without a body', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));

    const request = new NextRequest(
      'http://localhost:3000/api/internal/ai-proxy/ai/conversations/thread-1',
      { method: 'DELETE' },
    );

    const response = await DELETE(request, {
      params: Promise.resolve({ path: ['ai', 'conversations', 'thread-1'] }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8010/api/v1/ai/conversations/thread-1',
      expect.objectContaining({ method: 'DELETE', body: undefined }),
    );
    expect(response.status).toBe(204);
  });

  it('passes conversational SSE through without buffering the body', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('event: token\ndata: {"text":"Привет"}\n\n'));
        controller.close();
      },
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: {
          'content-type': 'text/event-stream',
        },
      }),
    );

    const request = new NextRequest('http://localhost:3000/api/internal/ai-proxy/ai/chat/stream', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({ message: 'Привет' }),
    });

    const response = await POST(request, {
      params: Promise.resolve({ path: ['ai', 'chat', 'stream'] }),
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://127.0.0.1:8010/api/v1/ai/chat/stream',
      expect.objectContaining({
        method: 'POST',
        headers: expect.any(Headers),
      }),
    );
    const [, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Headers).get('Accept')).toBe('text/event-stream');
    expect(init.signal).toBe(request.signal);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    await expect(response.text()).resolves.toContain('event: token');
  });

  it('rejects traversal segments and cross-origin mutations', async () => {
    const traversal = await GET(
      new NextRequest('http://localhost:3000/api/internal/ai-proxy/ai/conversations/..'),
      { params: Promise.resolve({ path: ['ai', 'conversations', '..'] }) },
    );
    expect(traversal.status).toBe(404);

    const crossOrigin = await POST(
      new NextRequest('http://localhost:3000/api/internal/ai-proxy/ai/chat', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'localhost:3000',
        },
        body: '{}',
      }),
      { params: Promise.resolve({ path: ['ai', 'chat'] }) },
    );
    expect(crossOrigin.status).toBe(403);
  });
});
