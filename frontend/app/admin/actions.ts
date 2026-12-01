'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import {
  archiveTerminalScanJobs,
  cancelScanJob,
  createStorageRoot,
  deleteScanJob,
  pauseScanJob,
  resumeScanJob,
  startScan,
  updateUserAccount,
  updateStorageRoot,
} from '@/lib/server/admin';
import { ApiError } from '@/lib/api/client';
import { logServerError, logServerInfo } from '@/lib/server/logger';
import { requireAdminUser } from '@/lib/server/session';
import type {
  AdminUserUpdateInput,
  ScanJobMode,
  ScanJobStatus,
  StorageRootCreateInput,
  StorageRootUpdateInput,
} from '@/lib/types/admin';

function getStringValue(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) {
      return true;
    }
  }
  return false;
}

function normalizeAdminReturnPath(rawValue: string, fallback: string): string {
  const trimmed = rawValue.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  if (hasControlChars(trimmed)) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'https://app.local');
    if (parsed.origin !== 'https://app.local') {
      return fallback;
    }
    if (parsed.pathname !== '/admin' && !parsed.pathname.startsWith('/admin/')) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}

function redirectWithParams(
  path: string,
  params: Record<string, string | number | null | undefined>,
): never {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  }

  const query = searchParams.toString();
  if (!query) {
    redirect(path);
  }

  redirect(`${path}${path.includes('?') ? '&' : '?'}${query}`);
}

function redirectWithError(path: string, message: string): never {
  redirectWithParams(path, { error: message });
}

function redirectWithFlag(path: string, flag: string): never {
  redirectWithParams(path, { [flag]: '1' });
}

function logAdminActionFailure(
  action: string,
  error: unknown,
  metadata?: Record<string, unknown>,
): void {
  logServerError(`Admin action failed: ${action}`, error, metadata);
}

function logAdminActionSuccess(action: string, metadata?: Record<string, unknown>): void {
  logServerInfo(`Admin action succeeded: ${action}`, metadata);
}

const scanJobStatuses = new Set<ScanJobStatus>([
  'queued',
  'running',
  'paused',
  'cancelled',
  'completed',
  'error',
]);

function parseScanJobStatuses(value: string): ScanJobStatus[] {
  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item): item is ScanJobStatus => scanJobStatuses.has(item as ScanJobStatus));
}

function revalidateAdminScanViews(jobId?: string): void {
  revalidatePath('/admin');
  revalidatePath('/admin/storage-roots');
  revalidatePath('/admin/scan-jobs');
  if (jobId) {
    revalidatePath(`/admin/scan-jobs/${jobId}`);
  }
}

export async function createStorageRootAction(formData: FormData): Promise<never> {
  await requireAdminUser('/admin/storage-roots/new');
  const name = getStringValue(formData, 'name');
  const sourceType = getStringValue(formData, 'source_type');
  const rootPath = getStringValue(formData, 'root_path');
  const scanMode = getStringValue(formData, 'scan_mode');
  const trustLevel = getStringValue(formData, 'trust_level');
  const priority = Number.parseInt(getStringValue(formData, 'priority'), 10);
  const notes = getStringValue(formData, 'notes');

  if (!name || !sourceType || !rootPath || !scanMode || !trustLevel || Number.isNaN(priority)) {
    redirectWithError('/admin/storage-roots/new', 'Заполните все обязательные поля источника.');
  }

  const payload: StorageRootCreateInput = {
    name,
    source_type: sourceType as StorageRootCreateInput['source_type'],
    root_path: rootPath,
    scan_mode: scanMode as StorageRootCreateInput['scan_mode'],
    trust_level: trustLevel as StorageRootCreateInput['trust_level'],
    priority,
    notes: notes || undefined,
  };

  try {
    await createStorageRoot(payload);
  } catch (error) {
    logAdminActionFailure('create_storage_root', error, { payload });
    const message = error instanceof ApiError ? error.message : 'Не удалось создать storage root.';
    redirectWithError('/admin/storage-roots/new', message);
  }

  logAdminActionSuccess('create_storage_root', { name, rootPath, sourceType });
  revalidatePath('/admin/storage-roots');
  revalidatePath('/admin');
  redirect('/admin/storage-roots?created=1');
}

export async function startScanAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/storage-roots',
  );
  await requireAdminUser(returnPath);
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const mode = (getStringValue(formData, 'mode') || 'incremental') as ScanJobMode;

  if (!storageRootId) {
    redirectWithError(returnPath, 'Не удалось определить источник для scan.');
  }

  let jobId: string;
  try {
    const response = await startScan({
      storage_root_ids: [storageRootId],
      mode,
    });
    jobId = response.job_id;
  } catch (error) {
    logAdminActionFailure('start_scan', error, { mode, storageRootId });
    const message = error instanceof ApiError ? error.message : 'Не удалось запустить scan job.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('start_scan', {
    jobId,
    mode,
    storageRootId,
  });
  revalidateAdminScanViews(jobId);
  redirect(`/admin/scan-jobs/${jobId}?queued=1`);
}

export async function startAllEnabledScanAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(getStringValue(formData, 'return_path'), '/admin');
  await requireAdminUser(returnPath);
  const mode = (getStringValue(formData, 'mode') || 'incremental') as ScanJobMode;

  let jobId: string;
  try {
    const response = await startScan({
      storage_root_ids: [],
      mode,
    });
    jobId = response.job_id;
  } catch (error) {
    logAdminActionFailure('start_all_enabled_scan', error, { mode });
    const message =
      error instanceof ApiError
        ? error.message
        : 'Не удалось запустить scan для всех enabled sources.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('start_all_enabled_scan', {
    jobId,
    mode,
  });
  revalidateAdminScanViews(jobId);
  redirect(`/admin/scan-jobs/${jobId}?queued=1`);
}

export async function updateStorageRootAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/storage-roots',
  );
  await requireAdminUser(returnPath);
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const name = getStringValue(formData, 'name');
  const rootPath = getStringValue(formData, 'root_path');
  const scanMode = getStringValue(formData, 'scan_mode');
  const trustLevel = getStringValue(formData, 'trust_level');
  const priorityRaw = getStringValue(formData, 'priority');
  const priority = priorityRaw ? Number.parseInt(priorityRaw, 10) : undefined;
  const isEnabled = getStringValue(formData, 'is_enabled');

  if (!storageRootId) {
    redirectWithError(returnPath, 'Не удалось определить storage root для обновления.');
  }

  const payload: StorageRootUpdateInput = {};
  if (name) {
    payload.name = name;
  }
  if (rootPath) {
    payload.root_path = rootPath;
  }
  if (scanMode) {
    payload.scan_mode = scanMode as StorageRootUpdateInput['scan_mode'];
  }
  if (trustLevel) {
    payload.trust_level = trustLevel as StorageRootUpdateInput['trust_level'];
  }
  if (priority !== undefined) {
    if (Number.isNaN(priority)) {
      redirectWithError(returnPath, 'Priority должен быть числом.');
    }
    payload.priority = priority;
  }
  if (isEnabled) {
    payload.is_enabled = isEnabled === 'true';
  }

  if (Object.keys(payload).length === 0) {
    redirectWithError(returnPath, 'Нет изменений для сохранения.');
  }

  try {
    await updateStorageRoot(storageRootId, payload);
  } catch (error) {
    logAdminActionFailure('update_storage_root', error, { storageRootId, payload });
    const message = error instanceof ApiError ? error.message : 'Не удалось обновить storage root.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('update_storage_root', { storageRootId, payload });
  revalidatePath('/admin');
  revalidatePath('/admin/storage-roots');
  revalidatePath(`/admin/storage-roots/${storageRootId}`);
  redirect(`${returnPath}${returnPath.includes('?') ? '&' : '?'}updated=1`);
}

export async function toggleStorageRootEnabledAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/storage-roots',
  );
  await requireAdminUser(returnPath);
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const nextEnabled = getStringValue(formData, 'next_enabled');

  if (!storageRootId || !nextEnabled) {
    redirectWithError(returnPath, 'Не удалось изменить состояние источника.');
  }

  try {
    await updateStorageRoot(storageRootId, { is_enabled: nextEnabled === 'true' });
  } catch (error) {
    logAdminActionFailure('toggle_storage_root_enabled', error, {
      storageRootId,
      nextEnabled,
    });
    const message =
      error instanceof ApiError ? error.message : 'Не удалось обновить состояние источника.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('toggle_storage_root_enabled', {
    storageRootId,
    nextEnabled: nextEnabled === 'true',
  });
  revalidatePath('/admin');
  revalidatePath('/admin/storage-roots');
  revalidatePath(`/admin/storage-roots/${storageRootId}`);
  redirect(`${returnPath}${returnPath.includes('?') ? '&' : '?'}updated=1`);
}

export async function pauseScanJobAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/scan-jobs',
  );
  await requireAdminUser(returnPath);
  const jobId = getStringValue(formData, 'job_id');

  if (!jobId) {
    redirectWithError(returnPath, 'Не удалось определить scan job для паузы.');
  }

  try {
    await pauseScanJob(jobId);
  } catch (error) {
    logAdminActionFailure('pause_scan_job', error, { jobId });
    const message =
      error instanceof ApiError ? error.message : 'Не удалось поставить scan job на паузу.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('pause_scan_job', { jobId });
  revalidateAdminScanViews(jobId);
  redirectWithFlag(returnPath, 'pause_requested');
}

export async function cancelScanJobAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/scan-jobs',
  );
  await requireAdminUser(returnPath);
  const jobId = getStringValue(formData, 'job_id');

  if (!jobId) {
    redirectWithError(returnPath, 'Не удалось определить scan job для отмены.');
  }

  try {
    await cancelScanJob(jobId);
  } catch (error) {
    logAdminActionFailure('cancel_scan_job', error, { jobId });
    const message = error instanceof ApiError ? error.message : 'Не удалось отменить scan job.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('cancel_scan_job', { jobId });
  revalidateAdminScanViews(jobId);
  redirectWithFlag(returnPath, 'cancel_requested');
}

export async function resumeScanJobAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/scan-jobs',
  );
  await requireAdminUser(returnPath);
  const jobId = getStringValue(formData, 'job_id');

  if (!jobId) {
    redirectWithError(returnPath, 'Не удалось определить scan job для возобновления.');
  }

  try {
    await resumeScanJob(jobId);
  } catch (error) {
    logAdminActionFailure('resume_scan_job', error, { jobId });
    const message = error instanceof ApiError ? error.message : 'Не удалось возобновить scan job.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('resume_scan_job', { jobId });
  revalidateAdminScanViews(jobId);
  redirectWithFlag(returnPath, 'resumed');
}

export async function deleteScanJobAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/scan-jobs',
  );
  await requireAdminUser(returnPath);
  const jobId = getStringValue(formData, 'job_id');

  if (!jobId) {
    redirectWithError(returnPath, 'Не удалось определить scan job для удаления.');
  }

  try {
    await deleteScanJob(jobId);
  } catch (error) {
    logAdminActionFailure('delete_scan_job', error, { jobId });
    const message =
      error instanceof ApiError ? error.message : 'Не удалось удалить scan job из истории.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('delete_scan_job', { jobId });
  revalidateAdminScanViews(jobId);
  redirectWithFlag(returnPath, 'deleted');
}

export async function bulkDeleteTerminalScanJobsAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/scan-jobs',
  );
  await requireAdminUser(returnPath);
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const statuses = parseScanJobStatuses(getStringValue(formData, 'statuses'));

  let archivedCount = 0;
  try {
    const response = await archiveTerminalScanJobs({
      statuses,
      storageRootId: storageRootId || undefined,
    });
    archivedCount = response.archived_count;
  } catch (error) {
    logAdminActionFailure('bulk_delete_terminal_scan_jobs', error, {
      statuses,
      storageRootId,
    });
    const message =
      error instanceof ApiError ? error.message : 'Не удалось очистить terminal history scan jobs.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('bulk_delete_terminal_scan_jobs', {
    statuses,
    storageRootId,
    archivedCount,
  });
  revalidateAdminScanViews();
  redirectWithParams(returnPath, {
    bulk_deleted: '1',
    archived_count: archivedCount,
  });
}

export async function updateAdminUserAction(formData: FormData): Promise<never> {
  const returnPath = normalizeAdminReturnPath(
    getStringValue(formData, 'return_path'),
    '/admin/users',
  );
  await requireAdminUser(returnPath);
  const userId = getStringValue(formData, 'user_id');
  const field = getStringValue(formData, 'field');
  const value = getStringValue(formData, 'value');

  if (!userId || !field || !value) {
    redirectWithError(returnPath, 'Недостаточно данных для обновления пользователя.');
  }

  const payload: AdminUserUpdateInput = {};
  if (field === 'is_admin') {
    payload.is_admin = value === 'true';
  } else if (field === 'is_active') {
    payload.is_active = value === 'true';
  } else {
    redirectWithError(returnPath, 'Неизвестное поле обновления пользователя.');
  }

  try {
    await updateUserAccount(userId, payload);
  } catch (error) {
    logAdminActionFailure('update_admin_user', error, { userId, payload });
    const message = error instanceof ApiError ? error.message : 'Не удалось обновить пользователя.';
    redirectWithError(returnPath, message);
  }

  logAdminActionSuccess('update_admin_user', { userId, payload });
  revalidatePath('/admin');
  revalidatePath('/admin/users');
  redirectWithFlag(returnPath, 'updated');
}
