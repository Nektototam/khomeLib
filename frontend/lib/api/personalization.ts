import { fetchAuthenticatedApi, fetchAuthenticatedApiByUrl } from '@/lib/api/client';
import type {
  PersonalContext,
  PersonalCopy,
  PersonalFullTextSearchRequest,
  PersonalFullTextSearchResponse,
  ReaderState,
  SaveReaderStateInput,
} from '@/lib/types/personalization';

function isBrowserRuntime(): boolean {
  return typeof window !== 'undefined';
}

function getAuthProxyUrl(path: string): string {
  return `/api/internal/auth-proxy${path}`;
}

async function fetchPersonalizationApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchAuthenticatedApiByUrl<T>(getAuthProxyUrl(path), {
      ...init,
      headers: {
        ...(init?.headers ?? {}),
      },
    });
  }

  return fetchAuthenticatedApi<T>(path, init);
}

export async function getPersonalContext(): Promise<PersonalContext> {
  return fetchPersonalizationApi<PersonalContext>('/me/context');
}

export async function getReaderState(contentItemId: string): Promise<ReaderState> {
  return fetchPersonalizationApi<ReaderState>(`/me/content-items/${contentItemId}/reader-state`);
}

export async function saveReaderState(
  contentItemId: string,
  payload: SaveReaderStateInput,
): Promise<ReaderState> {
  return fetchPersonalizationApi<ReaderState>(`/me/content-items/${contentItemId}/reader-state`, {
    method: 'PUT',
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
