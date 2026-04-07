import { fetchApiWithSession } from '@/lib/server/session';
import type {
  LyceumTrail,
  PersonalContext,
  PersonalCopy,
  PersonalFullTextSearchRequest,
  PersonalFullTextSearchResponse,
  ReaderState,
  SaveReaderStateInput,
} from '@/lib/types/personalization';

export async function getPersonalContext(): Promise<PersonalContext> {
  return fetchApiWithSession<PersonalContext>('/me/context');
}

export async function getLyceumTrail(): Promise<LyceumTrail> {
  return fetchApiWithSession<LyceumTrail>('/me/lyceum-trail');
}

export async function getReaderState(contentItemId: string): Promise<ReaderState> {
  return fetchApiWithSession<ReaderState>(`/me/content-items/${contentItemId}/reader-state`);
}

export async function saveReaderState(
  contentItemId: string,
  payload: SaveReaderStateInput,
): Promise<ReaderState> {
  return fetchApiWithSession<ReaderState>(`/me/content-items/${contentItemId}/reader-state`, {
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
  return fetchApiWithSession<PersonalCopy>(`/me/content-items/${contentItemId}/personal-copy`);
}

export async function searchPersonalFullText(
  payload: PersonalFullTextSearchRequest,
): Promise<PersonalFullTextSearchResponse> {
  return fetchApiWithSession<PersonalFullTextSearchResponse>('/me/search/full-text', {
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
