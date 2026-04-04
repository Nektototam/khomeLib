import { NextRequest, NextResponse } from 'next/server';

import { getAdminAuthHeaders } from '@/lib/api/admin';
import { getApiBaseUrl } from '@/lib/api/client';
import { logServerError, logServerWarn } from '@/lib/server/logger';

export const dynamic = 'force-dynamic';

type AdminProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^storage-roots(?:\/[^/]+(?:\/stats)?)?$/,
  /^admin\/scan-jobs(?:\/[^/]+)?$/,
  /^admin\/ingest-events$/,
];

function isAllowedProxyPath(pathname: string): boolean {
  return ALLOWED_PROXY_PATHS.some((pattern) => pattern.test(pathname));
}

function getApiUnavailableMessage(): string {
  return 'API временно недоступен. Проверьте, что backend запущен и NEXT_PUBLIC_API_BASE_URL настроен корректно.';
}

export async function GET(request: NextRequest, { params }: AdminProxyRouteContext) {
  const { path } = await params;
  const normalizedPath = path.join('/');

  if (!isAllowedProxyPath(normalizedPath)) {
    logServerWarn('Rejected unsupported internal admin proxy path', {
      normalizedPath,
    });
    return NextResponse.json(
      { detail: 'Этот internal admin proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  const upstreamUrl = `${getApiBaseUrl()}/${normalizedPath}${request.nextUrl.search}`;

  try {
    const response = await fetch(upstreamUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
      },
    });

    const body = await response.text();
    const contentType = response.headers.get('content-type') ?? 'application/json; charset=utf-8';

    return new NextResponse(body, {
      status: response.status,
      headers: {
        'content-type': contentType,
      },
    });
  } catch (error) {
    logServerError('Internal admin proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
    });
    return NextResponse.json(
      { detail: getApiUnavailableMessage() },
      { status: 502 },
    );
  }
}