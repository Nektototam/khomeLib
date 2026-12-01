import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { logServerWarn } from '@/lib/server/logger';

const SAFE_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;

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

export function validateProxyPath(
  segments: string[],
  allowedPatterns: readonly RegExp[],
): string | null {
  if (segments.length === 0) {
    return null;
  }

  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || !SAFE_SEGMENT_PATTERN.test(segment)) {
      return null;
    }
  }

  const normalizedPath = segments.join('/');
  if (!allowedPatterns.some((pattern) => pattern.test(normalizedPath))) {
    return null;
  }

  return normalizedPath;
}

export function buildSafeUpstreamUrl(
  apiBaseUrl: string,
  normalizedPath: string,
  search: string,
): string | null {
  const normalizedBase = apiBaseUrl.replace(/\/$/, '');

  try {
    const resolved = new URL(`${normalizedBase}/${normalizedPath}${search}`);
    if (!resolved.href.startsWith(`${normalizedBase}/`)) {
      return null;
    }
    return resolved.href;
  } catch {
    return null;
  }
}

export function validateSameOriginMutation(
  request: NextRequest,
  method: string,
): NextResponse | null {
  if (method === 'GET' || method === 'HEAD') {
    return null;
  }

  const originHeader = request.headers.get('origin');
  if (!originHeader) {
    return null;
  }

  const forwardedHost = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  const forwardedProto =
    request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(/:$/, '');
  const expectedOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : request.nextUrl.origin;

  try {
    const requestOrigin = new URL(originHeader).origin;
    if (requestOrigin === expectedOrigin) {
      return null;
    }
  } catch {
    // Reject malformed Origin headers on mutating requests.
  }

  logServerWarn('Rejected cross-origin proxy mutation', {
    method,
    origin: originHeader,
    expectedOrigin,
  });
  return NextResponse.json({ detail: 'Недопустимый источник запроса.' }, { status: 403 });
}

export function getResponseSetCookies(response: Response): string[] {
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

export const API_UNAVAILABLE_MESSAGE =
  'API временно недоступен. Проверьте, что backend запущен и соединение с сервером настроено корректно.';

export function buildProxyResponse(response: Response, body: string): NextResponse {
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

  appendSetCookieHeaders(response, nextResponse);

  const contentType = response.headers.get('content-type');
  if (contentType && !nextResponse.headers.has('content-type')) {
    nextResponse.headers.set('content-type', contentType);
  }

  return nextResponse;
}

export function appendSetCookieHeaders(upstream: Response, target: NextResponse): void {
  for (const setCookie of getResponseSetCookies(upstream)) {
    const parsedCookie = parseSetCookie(setCookie);
    if (parsedCookie) {
      target.cookies.set(parsedCookie.name, parsedCookie.value, parsedCookie.options);
      continue;
    }
    target.headers.append('set-cookie', setCookie);
  }
}
