'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { createStorageRoot, startScan, updateStorageRoot } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/client';
import type { ScanJobMode, StorageRootCreateInput, StorageRootUpdateInput } from '@/lib/types/admin';

function getStringValue(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value.trim() : '';
}

function redirectWithError(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

export async function createStorageRootAction(formData: FormData): Promise<never> {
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
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось создать storage root.';
    redirectWithError('/admin/storage-roots/new', message);
  }

  revalidatePath('/admin/storage-roots');
  revalidatePath('/admin');
  redirect('/admin/storage-roots?created=1');
}

export async function startScanAction(formData: FormData): Promise<never> {
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const mode = (getStringValue(formData, 'mode') || 'incremental') as ScanJobMode;
  const returnPath = getStringValue(formData, 'return_path') || '/admin/storage-roots';

  if (!storageRootId) {
    redirectWithError(returnPath, 'Не удалось определить источник для scan.');
  }

  try {
    const response = await startScan({
      storage_root_ids: [storageRootId],
      mode,
    });
    revalidatePath('/admin/scan-jobs');
    revalidatePath('/admin/storage-roots');
    revalidatePath('/admin');
    redirect(`/admin/scan-jobs/${response.job_id}?queued=1`);
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось запустить scan job.';
    redirectWithError(returnPath, message);
  }
}

export async function startAllEnabledScanAction(formData: FormData): Promise<never> {
  const mode = (getStringValue(formData, 'mode') || 'incremental') as ScanJobMode;
  const returnPath = getStringValue(formData, 'return_path') || '/admin';

  try {
    const response = await startScan({
      storage_root_ids: [],
      mode,
    });
    revalidatePath('/admin');
    revalidatePath('/admin/storage-roots');
    revalidatePath('/admin/scan-jobs');
    redirect(`/admin/scan-jobs/${response.job_id}?queued=1`);
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось запустить scan для всех enabled sources.';
    redirectWithError(returnPath, message);
  }
}

export async function updateStorageRootAction(formData: FormData): Promise<never> {
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const returnPath = getStringValue(formData, 'return_path') || '/admin/storage-roots';
  const name = getStringValue(formData, 'name');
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
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось обновить storage root.';
    redirectWithError(returnPath, message);
  }

  revalidatePath('/admin');
  revalidatePath('/admin/storage-roots');
  revalidatePath(`/admin/storage-roots/${storageRootId}`);
  redirect(`${returnPath}${returnPath.includes('?') ? '&' : '?'}updated=1`);
}

export async function toggleStorageRootEnabledAction(formData: FormData): Promise<never> {
  const storageRootId = getStringValue(formData, 'storage_root_id');
  const nextEnabled = getStringValue(formData, 'next_enabled');
  const returnPath = getStringValue(formData, 'return_path') || '/admin/storage-roots';

  if (!storageRootId || !nextEnabled) {
    redirectWithError(returnPath, 'Не удалось изменить состояние источника.');
  }

  try {
    await updateStorageRoot(storageRootId, { is_enabled: nextEnabled === 'true' });
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось обновить состояние источника.';
    redirectWithError(returnPath, message);
  }

  revalidatePath('/admin');
  revalidatePath('/admin/storage-roots');
  revalidatePath(`/admin/storage-roots/${storageRootId}`);
  redirect(`${returnPath}${returnPath.includes('?') ? '&' : '?'}updated=1`);
}
