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

export const dynamic = 'force-dynamic';

type AuthProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^auth\/(?:register|login|logout|me|sso\/exchange)$/,
  /^me\/context$/,
  /^me\/content-items\/[A-Za-z0-9._-]+\/reader-state$/,
  /^me\/content-items\/[A-Za-z0-9._-]+\/personal-copy$/,
  /^me\/search\/full-text$/,
  /^me\/notes$/,
  /^me\/notes\/[A-Za-z0-9._-]+$/,
  /^me\/selection$/,
  /^me\/selection\/[A-Za-z0-9._-]+$/,
  /^me\/lyceum-trail$/,
  /^me\/lyceum-trail\/entries$/,
  /^me\/lyceum-trail\/entries\/[A-Za-z0-9._-]+\/saved$/,
];

async function proxyRequest(
  request: NextRequest,
  context: AuthProxyRouteContext,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
): Promise<NextResponse> {
  const originRejection = validateSameOriginMutation(request, method);
  if (originRejection) {
    return originRejection;
  }

  const { path } = await context.params;
  const normalizedPath = validateProxyPath(path, ALLOWED_PROXY_PATHS);

  if (!normalizedPath) {
    logServerWarn('Rejected unsupported internal auth proxy path', { path, method });
    return NextResponse.json(
      { detail: 'Этот internal auth proxy path не поддерживается.' },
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
      { detail: 'Этот internal auth proxy path не поддерживается.' },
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
    logServerError('Internal auth proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
      method,
    });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}

export async function GET(request: NextRequest, context: AuthProxyRouteContext) {
  return proxyRequest(request, context, 'GET');
}

export async function POST(request: NextRequest, context: AuthProxyRouteContext) {
  return proxyRequest(request, context, 'POST');
}

export async function PUT(request: NextRequest, context: AuthProxyRouteContext) {
  return proxyRequest(request, context, 'PUT');
}

export async function DELETE(request: NextRequest, context: AuthProxyRouteContext) {
  return proxyRequest(request, context, 'DELETE');
}
