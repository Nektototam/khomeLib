import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GET } from '@/app/api/internal/reader-file/[fileId]/route';

describe('reader-file proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects invalid file identifiers', async () => {
    const request = new NextRequest('http://localhost:3000/api/internal/reader-file/..');
    const response = await GET(request, { params: Promise.resolve({ fileId: '..' }) });
    expect(response.status).toBe(400);
  });

  it('streams binary content with auth cookie and download headers', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([0x3c, 0x3f, 0x78, 0x6d, 0x6c]), {
        status: 200,
        headers: {
          'Content-Type': 'application/x-fictionbook+xml',
          'Content-Disposition': 'attachment; filename="picnic.fb2"',
          'Content-Length': '5',
        },
      }),
    );

    const request = new NextRequest('http://localhost:3000/api/internal/reader-file/file-123', {
      headers: { cookie: 'session=abc' },
    });

    const response = await GET(request, { params: Promise.resolve({ fileId: 'file-123' }) });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('application/x-fictionbook+xml');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="picnic.fb2"');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/content-files/file-123/download');
    expect((init?.headers as Headers).get('cookie')).toBe('session=abc');
  });
});
