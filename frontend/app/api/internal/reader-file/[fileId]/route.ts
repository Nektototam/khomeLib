import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getApiBaseUrl } from '@/lib/api/client';
import { logServerError, logServerWarn } from '@/lib/server/logger';
import { API_UNAVAILABLE_MESSAGE, buildSafeUpstreamUrl } from '@/lib/server/proxy';

export const dynamic = 'force-dynamic';

const SAFE_FILE_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

type ReaderFileRouteContext = {
  params: Promise<{
    fileId: string;
  }>;
};

export async function GET(request: NextRequest, context: ReaderFileRouteContext) {
  const { fileId } = await context.params;

  if (!fileId || !SAFE_FILE_ID_PATTERN.test(fileId) || fileId === '.' || fileId === '..') {
    logServerWarn('Rejected invalid reader file proxy id', { fileId });
    return NextResponse.json({ detail: 'Некорректный идентификатор файла.' }, { status: 400 });
  }

  const upstreamUrl = buildSafeUpstreamUrl(
    getApiBaseUrl(),
    `content-files/${fileId}/download`,
    '',
  );
  if (!upstreamUrl) {
    return NextResponse.json({ detail: 'Некорректный путь к файлу.' }, { status: 400 });
  }

  const requestHeaders = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) {
    requestHeaders.set('Cookie', cookie);
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: requestHeaders,
    });

    if (!upstreamResponse.ok) {
      const errorBody = await upstreamResponse.text();
      return new NextResponse(errorBody, {
        status: upstreamResponse.status,
        headers: {
          'Content-Type': upstreamResponse.headers.get('content-type') ?? 'application/json',
        },
      });
    }

    const responseHeaders = new Headers();
    responseHeaders.set(
      'Content-Type',
      upstreamResponse.headers.get('content-type') ?? 'application/octet-stream',
    );
    const contentDisposition = upstreamResponse.headers.get('content-disposition');
    if (contentDisposition) {
      responseHeaders.set('Content-Disposition', contentDisposition);
    }
    const contentLength = upstreamResponse.headers.get('content-length');
    if (contentLength) {
      responseHeaders.set('Content-Length', contentLength);
    }
    responseHeaders.set('Cache-Control', 'private, max-age=300');

    return new NextResponse(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders,
    });
  } catch (error) {
    logServerError('Reader file proxy request failed', error, { fileId, upstreamUrl });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}
