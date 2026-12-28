import { NextResponse } from 'next/server';

import { getApiBaseUrl } from '@/lib/api/client';
import { logServerError } from '@/lib/server/logger';
import {
  API_UNAVAILABLE_MESSAGE,
  buildProxyResponse,
  buildSafeUpstreamUrl,
} from '@/lib/server/proxy';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const upstreamUrl = buildSafeUpstreamUrl(getApiBaseUrl(), 'health/live', '');
  if (!upstreamUrl) {
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }

  try {
    const response = await fetch(upstreamUrl, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
      },
    });

    const body = await response.text();
    return buildProxyResponse(response, body);
  } catch (error) {
    logServerError('Internal health proxy request failed', error, { upstreamUrl });
    return NextResponse.json({ detail: API_UNAVAILABLE_MESSAGE }, { status: 502 });
  }
}
