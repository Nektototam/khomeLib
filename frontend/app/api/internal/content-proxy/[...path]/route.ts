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

type ContentProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^content-files\/[A-Za-z0-9._-]+\/downloads$/,
  /^content-files\/[A-Za-z0-9._-]+\/exports$/,
];

async function proxyRequest(
  request: NextRequest,
  context: ContentProxyRouteContext,
  method: 'GET' | 'POST',
): Promise<NextResponse> {
  const originRejection = validateSameOriginMutation(request, method);
  if (originRejection) {
    return originRejection;
  }

  const { path } = await context.params;
  const normalizedPath = validateProxyPath(path, ALLOWED_PROXY_PATHS);

  if (!normalizedPath) {
    logServerWarn('Rejected unsupported internal content proxy path', {
      path,
      method,
    });
    return NextResponse.json(
      { detail: 'Этот internal content proxy path не поддерживается.' },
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
      { detail: 'Этот internal content proxy path не поддерживается.' },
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
    logServerError('Internal content proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
      method,
    });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}

export async function GET(request: NextRequest, context: ContentProxyRouteContext) {
  return proxyRequest(request, context, 'GET');
}

export async function POST(request: NextRequest, context: ContentProxyRouteContext) {
  return proxyRequest(request, context, 'POST');
}
