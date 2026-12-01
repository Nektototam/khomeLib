import { afterEach, describe, expect, it, vi } from 'vitest';

import { getApiBaseUrl, getBrowserApiBaseUrl } from '@/lib/api/client';

describe('API base URL resolution', () => {
  const originalApiBaseUrl = process.env.API_BASE_URL;
  const originalPublicApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalApiBaseUrl === undefined) {
      delete process.env.API_BASE_URL;
    } else {
      process.env.API_BASE_URL = originalApiBaseUrl;
    }
    if (originalPublicApiBaseUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_BASE_URL;
    } else {
      process.env.NEXT_PUBLIC_API_BASE_URL = originalPublicApiBaseUrl;
    }
  });

  it('uses internal API_BASE_URL on the server while keeping NEXT_PUBLIC_API_BASE_URL for browser links', () => {
    process.env.API_BASE_URL = 'http://backend:8000/api/v1/';
    process.env.NEXT_PUBLIC_API_BASE_URL = '/api/v1/';
    vi.stubGlobal('window', undefined);

    expect(getApiBaseUrl()).toBe('http://backend:8000/api/v1');
    expect(getBrowserApiBaseUrl()).toBe('/api/v1');
  });

  it('never leaks server-only API_BASE_URL when running in the browser', () => {
    process.env.API_BASE_URL = 'http://backend:8000/api/v1';
    process.env.NEXT_PUBLIC_API_BASE_URL = '/api/v1';

    expect(getApiBaseUrl()).toBe('/api/v1');
    expect(getBrowserApiBaseUrl()).toBe('/api/v1');
  });
});
