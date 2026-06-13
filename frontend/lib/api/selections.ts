import { fetchAuthenticatedApi, fetchAuthenticatedApiByUrl } from '@/lib/api/client';
import type {
  AddSelectionInput,
  SelectionItemDto,
  SelectionListResponse,
} from '@/lib/types/selections';

function isBrowserRuntime(): boolean {
  return typeof globalThis.window !== 'undefined';
}

function getAuthProxyUrl(path: string): string {
  return `/api/internal/auth-proxy${path}`;
}

async function fetchSelectionApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchAuthenticatedApiByUrl<T>(getAuthProxyUrl(path), init);
  }

  return fetchAuthenticatedApi<T>(path, init);
}

export async function addToSelection(payload: AddSelectionInput): Promise<SelectionItemDto> {
  return fetchSelectionApi<SelectionItemDto>('/me/selection', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      content_item_id: payload.content_item_id,
      note: payload.note ?? null,
      source: payload.source ?? null,
    }),
  });
}

export async function listSelection(): Promise<SelectionListResponse> {
  return fetchSelectionApi<SelectionListResponse>('/me/selection');
}

export async function removeFromSelection(selectionId: string): Promise<void> {
  return fetchSelectionApi<void>(`/me/selection/${selectionId}`, {
    method: 'DELETE',
  });
}
