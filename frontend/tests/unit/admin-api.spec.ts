import { afterEach, describe, expect, it, vi } from 'vitest';

import { getScanJob, listStorageRoots } from '@/lib/api/admin';

describe('admin api client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the same-origin admin proxy in browser runtime', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0, limit: 5, offset: 10 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await listStorageRoots({ limit: 5, offset: 10 });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/internal/admin-proxy/storage-roots?limit=5&offset=10',
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({
          Accept: 'application/json',
        }),
      }),
    );
  });

  it('uses the same-origin admin proxy for job detail refreshes in browser runtime', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'job-1',
          storage_root_id: 'root-1',
          job_type: 'scan',
          mode: 'incremental',
          status: 'running',
          started_at: '2026-04-03T09:00:00Z',
          finished_at: null,
          stats: {},
          requested_action: null,
          requested_action_at: null,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );

    await getScanJob('job-1');

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/internal/admin-proxy/admin/scan-jobs/job-1',
      expect.objectContaining({
        cache: 'no-store',
        headers: expect.objectContaining({
          Accept: 'application/json',
        }),
      }),
    );
  });
});
