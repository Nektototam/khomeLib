import { fetchAuthenticatedApi, fetchAuthenticatedApiByUrl } from '@/lib/api/client';
import type {
  LyceumTrail,
  LyceumTrailEntry,
  PersonalContext,
  PersonalCopy,
  PersonalFullTextSearchRequest,
  PersonalFullTextSearchResponse,
  RecordLyceumTrailEntryInput,
  ReaderState,
  SaveReaderStateInput,
} from '@/lib/types/personalization';

function isBrowserRuntime(): boolean {
  return typeof globalThis.window !== 'undefined';
}

function getAuthProxyUrl(path: string): string {
  return `/api/internal/auth-proxy${path}`;
}

async function fetchPersonalizationApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchAuthenticatedApiByUrl<T>(getAuthProxyUrl(path), init);
  }

  return fetchAuthenticatedApi<T>(path, init);
}

export async function getPersonalContext(): Promise<PersonalContext> {
  return fetchPersonalizationApi<PersonalContext>('/me/context');
}

export async function getLyceumTrail(): Promise<LyceumTrail> {
  return fetchPersonalizationApi<LyceumTrail>('/me/lyceum-trail');
}

export async function recordLyceumTrailEntry(
  payload: RecordLyceumTrailEntryInput,
): Promise<LyceumTrailEntry> {
  return fetchPersonalizationApi<LyceumTrailEntry>('/me/lyceum-trail/entries', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      mode: payload.mode,
      content_item_id: payload.content_item_id ?? null,
      title: payload.title ?? null,
      fragment: payload.fragment ?? null,
      place_label: payload.place_label ?? null,
      place_hint: payload.place_hint ?? null,
      question: payload.question,
      answer: payload.answer,
      source_titles: payload.source_titles ?? [],
      source_session_id: payload.source_session_id ?? null,
      source_message_id: payload.source_message_id,
    }),
  });
}

export async function saveLyceumTrailEntry(entryId: string): Promise<LyceumTrailEntry> {
  return fetchPersonalizationApi<LyceumTrailEntry>(`/me/lyceum-trail/entries/${entryId}/saved`, {
    method: 'PUT',
  });
}

export async function unsaveLyceumTrailEntry(entryId: string): Promise<void> {
  return fetchPersonalizationApi<void>(`/me/lyceum-trail/entries/${entryId}/saved`, {
    method: 'DELETE',
  });
}

export async function getReaderState(contentItemId: string): Promise<ReaderState> {
  return fetchPersonalizationApi<ReaderState>(`/me/content-items/${contentItemId}/reader-state`);
}

export async function saveReaderState(
  contentItemId: string,
  payload: SaveReaderStateInput,
  options?: { keepalive?: boolean },
): Promise<ReaderState> {
  return fetchPersonalizationApi<ReaderState>(`/me/content-items/${contentItemId}/reader-state`, {
    method: 'PUT',
    ...(options?.keepalive ? { keepalive: true } : {}),
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      current_locator: payload.current_locator,
      progress_percent: payload.progress_percent,
      view_preferences: payload.view_preferences ?? {},
    }),
  });
}

export async function getPersonalCopy(contentItemId: string): Promise<PersonalCopy> {
  return fetchPersonalizationApi<PersonalCopy>(`/me/content-items/${contentItemId}/personal-copy`);
}

export async function addPersonalCopy(contentItemId: string): Promise<PersonalCopy> {
  return fetchPersonalizationApi<PersonalCopy>(`/me/content-items/${contentItemId}/personal-copy`, {
    method: 'POST',
  });
}

export async function deletePersonalCopy(contentItemId: string): Promise<void> {
  return fetchPersonalizationApi<void>(`/me/content-items/${contentItemId}/personal-copy`, {
    method: 'DELETE',
  });
}

export async function searchPersonalFullText(
  payload: PersonalFullTextSearchRequest,
): Promise<PersonalFullTextSearchResponse> {
  return fetchPersonalizationApi<PersonalFullTextSearchResponse>('/me/search/full-text', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: payload.query,
      limit: payload.limit ?? 10,
      offset: payload.offset ?? 0,
    }),
  });
}
