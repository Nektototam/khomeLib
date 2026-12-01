import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getApiBaseUrl } from '@/lib/api/client';
import { logServerError, logServerWarn } from '@/lib/server/logger';
import {
  API_UNAVAILABLE_MESSAGE,
  buildProxyResponse,
  buildSafeUpstreamUrl,
  validateProxyPath,
  validateSameOriginMutation,
} from '@/lib/server/proxy';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

type AdminProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^storage-roots(?:\/[A-Za-z0-9._-]+(?:\/stats)?)?$/,
  /^admin\/scan-jobs(?:\/[A-Za-z0-9._-]+)?$/,
  /^admin\/ingest-events$/,
  /^admin\/users(?:\/[A-Za-z0-9._-]+)?$/,
  /^admin\/eval\/conversational$/,
];

async function proxyRequest(
  request: NextRequest,
  { params }: AdminProxyRouteContext,
  method: 'GET' | 'PATCH' | 'POST' | 'DELETE',
) {
  const originRejection = validateSameOriginMutation(request, method);
  if (originRejection) {
    return originRejection;
  }

  let currentUser;
  try {
    currentUser = await getCurrentSessionUser();
  } catch (error) {
    logServerError('Internal admin proxy session check failed', error, { method });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }

  if (!currentUser) {
    return NextResponse.json({ detail: 'Требуется вход в систему.' }, { status: 401 });
  }
  if (!currentUser.is_admin) {
    return NextResponse.json({ detail: 'Требуются права администратора.' }, { status: 403 });
  }

  const { path } = await params;
  const normalizedPath = validateProxyPath(path, ALLOWED_PROXY_PATHS);
  if (!normalizedPath) {
    logServerWarn('Rejected unsupported internal admin proxy path', {
      path,
      method,
    });
    return NextResponse.json(
      { detail: 'Этот internal admin proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  const upstreamUrl = buildSafeUpstreamUrl(
    getApiBaseUrl(),
    normalizedPath,
    request.nextUrl.search,
  );
  if (!upstreamUrl) {
    return NextResponse.json(
      { detail: 'Этот internal admin proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  const requestBody = method === 'GET' ? undefined : await request.text();
  const requestHeaders = new Headers({
    Accept: 'application/json',
  });

  const contentType = request.headers.get('content-type');
  if (contentType) {
    requestHeaders.set('Content-Type', contentType);
  }

  const cookie = request.headers.get('cookie');
  if (cookie) {
    requestHeaders.set('Cookie', cookie);
  }

  try {
    const response = await fetch(upstreamUrl, {
      method,
      cache: 'no-store',
      headers: requestHeaders,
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
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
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
