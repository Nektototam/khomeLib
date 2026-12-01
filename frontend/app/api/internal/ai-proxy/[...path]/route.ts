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

type AiProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^ai\/chat$/,
  /^ai\/chat\/stream$/,
  /^ai\/chat\/library$/,
  /^ai\/chat\/content-items\/[A-Za-z0-9._-]+$/,
  /^ai\/conversations$/,
  /^ai\/conversations\/[A-Za-z0-9._-]+$/,
];

async function proxyRequest(
  request: NextRequest,
  context: AiProxyRouteContext,
  method: 'GET' | 'POST' | 'DELETE',
): Promise<NextResponse> {
  const originRejection = validateSameOriginMutation(request, method);
  if (originRejection) {
    return originRejection;
  }

  const { path } = await context.params;
  const normalizedPath = validateProxyPath(path, ALLOWED_PROXY_PATHS);

  if (!normalizedPath) {
    logServerWarn('Rejected unsupported internal AI proxy path', {
      path,
      method,
    });
    return NextResponse.json(
      { detail: 'Этот internal AI proxy path не поддерживается.' },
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
      { detail: 'Этот internal AI proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  const requestBody = method === 'GET' || method === 'DELETE' ? undefined : await request.text();
  const isStreamPath = normalizedPath === 'ai/chat/stream';
  const requestHeaders = new Headers({
    Accept: isStreamPath ? 'text/event-stream' : 'application/json',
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
      signal: request.signal,
      headers: requestHeaders,
      body: requestBody,
    });

    const upstreamType = response.headers.get('content-type') ?? '';
    if (isStreamPath && response.body && upstreamType.includes('text/event-stream')) {
      return new NextResponse(response.body, {
        status: response.status,
        headers: {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        },
      });
    }

    const body = await response.text();
    return buildProxyResponse(response, body);
  } catch (error) {
    logServerError('Internal AI proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
      method,
    });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}

export async function GET(request: NextRequest, context: AiProxyRouteContext) {
  return proxyRequest(request, context, 'GET');
}

export async function POST(request: NextRequest, context: AiProxyRouteContext) {
  return proxyRequest(request, context, 'POST');
}

export async function DELETE(request: NextRequest, context: AiProxyRouteContext) {
  return proxyRequest(request, context, 'DELETE');
}
