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
  /^admin\/users(?:\/[^/]+)?$/,
];

function isAllowedProxyPath(pathname: string): boolean {
  return ALLOWED_PROXY_PATHS.some((pattern) => pattern.test(pathname));
}

function getApiUnavailableMessage(): string {
  return 'API временно недоступен. Проверьте, что backend запущен и NEXT_PUBLIC_API_BASE_URL настроен корректно.';
}

function buildProxyResponse(response: Response, body: string): NextResponse {
  const nextResponse = response.status === 204 || response.status === 205 || response.status === 304
    ? new NextResponse(null, { status: response.status })
    : new NextResponse(body, {
        status: response.status,
        headers: {
          'content-type': response.headers.get('content-type') ?? 'application/json; charset=utf-8',
        },
      });

  const setCookie = response.headers.get('set-cookie');
  if (setCookie) {
    nextResponse.headers.set('set-cookie', setCookie);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && !nextResponse.headers.has('content-type')) {
    nextResponse.headers.set('content-type', contentType);
  }

  return nextResponse;
}

async function proxyRequest(
  request: NextRequest,
  { params }: AdminProxyRouteContext,
  method: 'GET' | 'PATCH' | 'POST' | 'DELETE',
) {
  const { path } = await params;
  const normalizedPath = path.join('/');

  if (!isAllowedProxyPath(normalizedPath)) {
    logServerWarn('Rejected unsupported internal admin proxy path', {
      normalizedPath,
      method,
    });
    return NextResponse.json(
      { detail: 'Этот internal admin proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  const upstreamUrl = `${getApiBaseUrl()}/${normalizedPath}${request.nextUrl.search}`;
  const requestBody = method === 'GET' ? undefined : await request.text();

  try {
    const response = await fetch(upstreamUrl, {
      method,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...getAdminAuthHeaders(),
        ...(request.headers.get('content-type') ? { 'Content-Type': request.headers.get('content-type') as string } : {}),
        ...(request.headers.get('cookie') ? { Cookie: request.headers.get('cookie') as string } : {}),
      },
      body: requestBody,
    });

    const body = await response.text();
    return buildProxyResponse(response, body);
  } catch (error) {
    logServerError('Internal admin proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
      method,
    });
    return NextResponse.json(
      { detail: getApiUnavailableMessage() },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest, context: AdminProxyRouteContext) {
  return proxyRequest(request, context, 'GET');
}

export async function PATCH(request: NextRequest, context: AdminProxyRouteContext) {
  return proxyRequest(request, context, 'PATCH');
}

export async function POST(request: NextRequest, context: AdminProxyRouteContext) {
  return proxyRequest(request, context, 'POST');
}

export async function DELETE(request: NextRequest, context: AdminProxyRouteContext) {
  return proxyRequest(request, context, 'DELETE');
}