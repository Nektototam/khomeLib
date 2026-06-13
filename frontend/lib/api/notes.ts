import { fetchAuthenticatedApi, fetchAuthenticatedApiByUrl } from '@/lib/api/client';
import type { CreateNoteInput, NoteDto, NoteListResponse } from '@/lib/types/notes';

function isBrowserRuntime(): boolean {
  return typeof globalThis.window !== 'undefined';
}

function getAuthProxyUrl(path: string): string {
  return `/api/internal/auth-proxy${path}`;
}

async function fetchNotesApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchAuthenticatedApiByUrl<T>(getAuthProxyUrl(path), init);
  }

  return fetchAuthenticatedApi<T>(path, init);
}

export async function createNote(payload: CreateNoteInput): Promise<NoteDto> {
  return fetchNotesApi<NoteDto>('/me/notes', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      content_item_id: payload.content_item_id,
      kind: payload.kind ?? 'note',
      body: payload.body,
      locator: payload.locator ?? null,
      source: payload.source ?? null,
    }),
  });
}

export async function listNotes(contentItemId?: string): Promise<NoteListResponse> {
  const search = contentItemId
    ? `?content_item_id=${encodeURIComponent(contentItemId)}`
    : '';
  return fetchNotesApi<NoteListResponse>(`/me/notes${search}`);
}

export async function deleteNote(noteId: string): Promise<void> {
  return fetchNotesApi<void>(`/me/notes/${noteId}`, {
    method: 'DELETE',
  });
}
