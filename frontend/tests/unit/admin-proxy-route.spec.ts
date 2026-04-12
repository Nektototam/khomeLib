import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/api/client', () => ({
  getApiBaseUrl: () => 'http://127.0.0.1:8010/api/v1',
}));

vi.mock('@/lib/api/admin', () => ({
  getAdminAuthHeaders: () => ({}),
}));

vi.mock('@/lib/server/logger', () => ({
  logServerError: vi.fn(),
  logServerWarn: vi.fn(),
}));

import { DELETE } from '@/app/api/internal/admin-proxy/[...path]/route';

describe('internal admin proxy route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves empty 204 delete responses from the upstream admin api', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, {
        status: 204,
      }),
    );

    const request = new NextRequest(
      'http://localhost:3000/api/internal/admin-proxy/admin/scan-jobs/job-1',
      {
        method: 'DELETE',
        headers: {
          cookie: 'khomelib_session=token-123',
        },
      },
    );

    const response = await DELETE(request, {
      params: Promise.resolve({ path: ['admin', 'scan-jobs', 'job-1'] }),
    });

    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe('');
  });
});
