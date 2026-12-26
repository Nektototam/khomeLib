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

type TtsProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^tts\/config$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts\/status$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts\/state$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts\/locate$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts\/chapters\/\d+\/prepare$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts\/chapters\/\d+\/audio$/,
  /^content-items\/[A-Za-z0-9._-]+\/tts\/chapters\/\d+\/sync$/,
];

const AUDIO_PATH_PATTERN = /^content-items\/[A-Za-z0-9._-]+\/tts\/chapters\/\d+\/audio$/;

const AUDIO_RESPONSE_HEADERS = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
  'cache-control',
] as const;

async function proxyAudioRequest(
  request: NextRequest,
  normalizedPath: string,
  upstreamUrl: string,
  method: 'GET' | 'HEAD',
): Promise<NextResponse> {
  const requestHeaders = new Headers();
  const cookie = request.headers.get('cookie');
  if (cookie) {
    requestHeaders.set('Cookie', cookie);
  }
  const range = request.headers.get('range');
  if (range) {
    requestHeaders.set('Range', range);
  }
  const ifRange = request.headers.get('if-range');
  if (ifRange) {
    requestHeaders.set('If-Range', ifRange);
  }

  try {
    const upstreamResponse = await fetch(upstreamUrl, {
      method,
      cache: 'no-store',
      headers: requestHeaders,
    });

    if (!upstreamResponse.ok && upstreamResponse.status !== 206 && upstreamResponse.status !== 416) {
      const errorBody = await upstreamResponse.text();
      return new NextResponse(errorBody, {
        status: upstreamResponse.status,
        headers: {
          'content-type':
            upstreamResponse.headers.get('content-type') ?? 'application/json; charset=utf-8',
        },
      });
    }

    const responseHeaders = new Headers();
    for (const headerName of AUDIO_RESPONSE_HEADERS) {
      const value = upstreamResponse.headers.get(headerName);
      if (value) {
        responseHeaders.set(headerName, value);
      }
    }
    if (!responseHeaders.has('content-type')) {
      responseHeaders.set('content-type', 'audio/mp4');
    }

    return new NextResponse(method === 'HEAD' ? null : upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders,
    });
  } catch (error) {
    logServerError('Internal TTS audio proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
      method,
    });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}

async function proxyRequest(
  request: NextRequest,
  context: TtsProxyRouteContext,
  method: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE',
): Promise<NextResponse> {
  const originRejection = validateSameOriginMutation(request, method);
  if (originRejection) {
    return originRejection;
  }

  const { path } = await context.params;
  const normalizedPath = validateProxyPath(path, ALLOWED_PROXY_PATHS);
  if (!normalizedPath) {
    logServerWarn('Rejected unsupported internal TTS proxy path', { path, method });
    return NextResponse.json(
      { detail: 'Этот internal TTS proxy path не поддерживается.' },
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
      { detail: 'Этот internal TTS proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  if ((method === 'GET' || method === 'HEAD') && AUDIO_PATH_PATTERN.test(normalizedPath)) {
    return proxyAudioRequest(request, normalizedPath, upstreamUrl, method);
  }

  const requestBody =
    method === 'GET' || method === 'HEAD' ? undefined : await request.text();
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
    logServerError('Internal TTS proxy request failed', error, {
      normalizedPath,
      upstreamUrl,
      method,
    });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}

export async function GET(request: NextRequest, context: TtsProxyRouteContext) {
  return proxyRequest(request, context, 'GET');
}

export async function HEAD(request: NextRequest, context: TtsProxyRouteContext) {
  return proxyRequest(request, context, 'HEAD');
}

export async function POST(request: NextRequest, context: TtsProxyRouteContext) {
  return proxyRequest(request, context, 'POST');
}

export async function PUT(request: NextRequest, context: TtsProxyRouteContext) {
  return proxyRequest(request, context, 'PUT');
}

export async function DELETE(request: NextRequest, context: TtsProxyRouteContext) {
  return proxyRequest(request, context, 'DELETE');
}
