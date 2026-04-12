import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { cookiesMock, redirectMock, fetchApiByUrlMock, MockApiError } = vi.hoisted(() => {
  class TestApiError extends Error {
    status: number;

    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }

  return {
    cookiesMock: vi.fn(),
    redirectMock: vi.fn((target: string) => {
      throw new Error(`REDIRECT:${target}`);
    }),
    fetchApiByUrlMock: vi.fn(),
    MockApiError: TestApiError,
  };
});

vi.mock('next/headers', () => ({
  cookies: cookiesMock,
}));

vi.mock('next/navigation', () => ({
  redirect: redirectMock,
}));

vi.mock('@/lib/api/client', () => ({
  ApiError: MockApiError,
  fetchApiByUrl: fetchApiByUrlMock,
  getApiBaseUrl: () => 'http://localhost:8000/api/v1',
}));

import {
  buildBackendCookieHeader,
  fetchApiWithSession,
  getCurrentSessionUser,
  requireAuthenticatedUser,
  SESSION_COOKIE_NAME,
} from '@/lib/server/session';

describe('session helpers', () => {
  beforeEach(() => {
    cookiesMock.mockResolvedValue({
      get: vi.fn((name: string) => {
        if (name === SESSION_COOKIE_NAME) {
          return { value: 'session-token-123' };
        }
        return undefined;
      }),
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('builds backend cookie header from the session cookie', async () => {
    await expect(buildBackendCookieHeader()).resolves.toBe('khomelib_session=session-token-123');
  });

  it('forwards session cookie when calling backend helpers', async () => {
    fetchApiByUrlMock.mockResolvedValue({ ok: true });

    await fetchApiWithSession('/auth/me');

    expect(fetchApiByUrlMock).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Cookie: 'khomelib_session=session-token-123',
        }),
      }),
    );
  });

  it('returns null for unauthenticated current user lookups', async () => {
    fetchApiByUrlMock.mockRejectedValue(new MockApiError(401, 'Unauthorized'));

    await expect(getCurrentSessionUser()).resolves.toBeNull();
  });

  it('redirects unauthenticated access to login with return path', async () => {
    fetchApiByUrlMock.mockRejectedValue(new MockApiError(401, 'Unauthorized'));

    await expect(requireAuthenticatedUser('/me')).rejects.toThrow(
      'REDIRECT:/login?return_to=%2Fme',
    );
    expect(redirectMock).toHaveBeenCalledWith('/login?return_to=%2Fme');
  });
});
