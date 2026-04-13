import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { getApiBaseUrl } from '@/lib/api/client';
import { logServerError, logServerWarn } from '@/lib/server/logger';

export const dynamic = 'force-dynamic';

type ParsedSetCookie = {
  name: string;
  value: string;
  options: {
    domain?: string;
    expires?: Date;
    httpOnly?: boolean;
    maxAge?: number;
    path?: string;
    sameSite?: 'lax' | 'strict' | 'none';
    secure?: boolean;
  };
};

type AuthProxyRouteContext = {
  params: Promise<{
    path: string[];
  }>;
};

const ALLOWED_PROXY_PATHS = [
  /^auth\/(?:register|login|logout|me)$/,
  /^me\/context$/,
  /^me\/content-items\/[^/]+\/reader-state$/,
  /^me\/content-items\/[^/]+\/personal-copy$/,
  /^me\/search\/full-text$/,
];

function isAllowedProxyPath(pathname: string): boolean {
  return ALLOWED_PROXY_PATHS.some((pattern) => pattern.test(pathname));
}

function getApiUnavailableMessage(): string {
  return 'API временно недоступен. Проверьте, что backend запущен и NEXT_PUBLIC_API_BASE_URL настроен корректно.';
}

function getResponseSetCookies(response: Response): string[] {
  const maybeHeaders = response.headers as Headers & {
    getSetCookie?: () => string[];
  };

  if (typeof maybeHeaders.getSetCookie === 'function') {
    return maybeHeaders.getSetCookie();
  }

  const setCookie = response.headers.get('set-cookie');
  return setCookie ? [setCookie] : [];
}

function parseSetCookie(cookie: string): ParsedSetCookie | null {
  const [nameValue, ...attributeParts] = cookie
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);

  if (!nameValue) {
    return null;
  }

  const separatorIndex = nameValue.indexOf('=');
  if (separatorIndex <= 0) {
    return null;
  }

  const name = nameValue.slice(0, separatorIndex).trim();
  const value = nameValue.slice(separatorIndex + 1);
  const options: ParsedSetCookie['options'] = {};

  for (const attribute of attributeParts) {
    const [rawKey, ...rawValueParts] = attribute.split('=');
    const key = rawKey.trim().toLowerCase();
    const rawValue = rawValueParts.join('=').trim();

    switch (key) {
      case 'domain':
        options.domain = rawValue;
        break;
      case 'expires':
        if (rawValue) {
          options.expires = new Date(rawValue);
        }
        break;
      case 'httponly':
        options.httpOnly = true;
        break;
      case 'max-age': {
        const parsedMaxAge = Number(rawValue);
        if (!Number.isNaN(parsedMaxAge)) {
          options.maxAge = parsedMaxAge;
        }
        break;
      }
      case 'path':
        options.path = rawValue;
        break;
      case 'samesite': {
        const sameSite = rawValue.toLowerCase();
        if (sameSite === 'lax' || sameSite === 'strict' || sameSite === 'none') {
          options.sameSite = sameSite;
        }
        break;
      }
      case 'secure':
        options.secure = true;
        break;
      default:
        break;
    }
  }

  return { name, value, options };
}

function buildProxyResponse(response: Response, body: string): NextResponse {
  const nextResponse =
    response.status === 204 || response.status === 205 || response.status === 304
      ? new NextResponse(null, { status: response.status })
      : new NextResponse(body, {
          status: response.status,
          headers: {
            'content-type':
              response.headers.get('content-type') ?? 'application/json; charset=utf-8',
          },
        });

  for (const setCookie of getResponseSetCookies(response)) {
    const parsedCookie = parseSetCookie(setCookie);

    if (parsedCookie) {
      nextResponse.cookies.set(parsedCookie.name, parsedCookie.value, parsedCookie.options);
      continue;
    }

    nextResponse.headers.append('set-cookie', setCookie);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && !nextResponse.headers.has('content-type')) {
    nextResponse.headers.set('content-type', contentType);
  }

  return nextResponse;
}

async function proxyRequest(
  request: NextRequest,
  context: AuthProxyRouteContext,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
): Promise<NextResponse> {
  const { path } = await context.params;
  const normalizedPath = path.join('/');

  if (!isAllowedProxyPath(normalizedPath)) {
    logServerWarn('Rejected unsupported internal auth proxy path', { normalizedPath, method });
    return NextResponse.json(
      { detail: 'Этот internal auth proxy path не поддерживается.' },
      { status: 404 },
    );
  }

  const upstreamUrl = `${getApiBaseUrl()}/${normalizedPath}${request.nextUrl.search}`;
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
    return NextResponse.json({ detail: getApiUnavailableMessage() }, { status: 502 });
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
