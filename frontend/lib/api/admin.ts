import { ApiError, fetchApi } from '@/lib/api/client';
import type {
  IngestEventDto,
  PaginatedResponse,
  ScanEnqueueResponse,
  ScanJobDto,
  ScanJobMode,
  StorageRootCreateInput,
  StorageRootDto,
  StorageRootStatsDto,
  StorageRootUpdateInput,
} from '@/lib/types/admin';

type AdminAuthCredentials = {
  username: string;
  password: string;
};

type ListStorageRootsParams = {
  limit?: number;
  offset?: number;
};

type ListScanJobsParams = {
  limit?: number;
  offset?: number;
  status?: string;
  storageRootId?: string;
};

type ListIngestEventsParams = {
  limit?: number;
  offset?: number;
  status?: string;
  contentFileId?: string;
};

function getAdminCredentials(): AdminAuthCredentials | null {
  const username =
    process.env.KHOMELIB_FRONTEND_ADMIN_USERNAME
    ?? process.env.KHOMELIB_ADMIN_USERNAME
    ?? 'admin';
  const password =
    process.env.KHOMELIB_FRONTEND_ADMIN_PASSWORD
    ?? process.env.KHOMELIB_ADMIN_PASSWORD
    ?? '';

  if (!password) {
    return null;
  }

  return { username, password };
}

function getAdminAuthHeaders(): HeadersInit {
  const credentials = getAdminCredentials();
  if (credentials === null) {
    return {};
  }

  const token = Buffer.from(`${credentials.username}:${credentials.password}`).toString('base64');
  return {
    Authorization: `Basic ${token}`,
  };
}

async function fetchAdminApi<T>(path: string, init?: RequestInit): Promise<T> {
  return fetchApi<T>(path, {
    ...init,
    headers: {
      ...getAdminAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
}

function buildQueryString(params: Record<string, string | number | undefined>): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      searchParams.set(key, String(value));
    }
  }

  return searchParams.toString();
}

export async function listStorageRoots(
  params: ListStorageRootsParams = {},
): Promise<PaginatedResponse<StorageRootDto>> {
  const query = buildQueryString({
    limit: params.limit ?? 100,
    offset: params.offset ?? 0,
  });
  return fetchAdminApi<PaginatedResponse<StorageRootDto>>(`/storage-roots?${query}`);
}

export async function createStorageRoot(
  payload: StorageRootCreateInput,
): Promise<StorageRootDto> {
  return fetchAdminApi<StorageRootDto>('/storage-roots', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function getStorageRoot(storageRootId: string): Promise<StorageRootDto> {
  return fetchAdminApi<StorageRootDto>(`/storage-roots/${storageRootId}`);
}

export async function updateStorageRoot(
  storageRootId: string,
  payload: StorageRootUpdateInput,
): Promise<StorageRootDto> {
  return fetchAdminApi<StorageRootDto>(`/storage-roots/${storageRootId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function getStorageRootStats(storageRootId: string): Promise<StorageRootStatsDto> {
  return fetchAdminApi<StorageRootStatsDto>(`/storage-roots/${storageRootId}/stats`);
}

export async function listScanJobs(
  params: ListScanJobsParams = {},
): Promise<PaginatedResponse<ScanJobDto>> {
  const query = buildQueryString({
    limit: params.limit ?? 50,
    offset: params.offset ?? 0,
    status: params.status,
    storage_root_id: params.storageRootId,
  });
  return fetchAdminApi<PaginatedResponse<ScanJobDto>>(`/admin/scan-jobs?${query}`);
}

export async function getScanJob(jobId: string): Promise<ScanJobDto> {
  return fetchAdminApi<ScanJobDto>(`/admin/scan-jobs/${jobId}`);
}

export async function listIngestEvents(
  params: ListIngestEventsParams = {},
): Promise<PaginatedResponse<IngestEventDto>> {
  const query = buildQueryString({
    limit: params.limit ?? 20,
    offset: params.offset ?? 0,
    status: params.status,
    content_file_id: params.contentFileId,
  });
  return fetchAdminApi<PaginatedResponse<IngestEventDto>>(`/admin/ingest-events?${query}`);
}

export async function startScan(payload: {
  storage_root_ids: string[];
  mode?: ScanJobMode;
}): Promise<ScanEnqueueResponse> {
  try {
    return await fetchAdminApi<ScanEnqueueResponse>('/admin/scan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        storage_root_ids: payload.storage_root_ids,
        mode: payload.mode ?? 'incremental',
      }),
    });
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(500, 'Не удалось запустить scan job.');
  }
}
