import { fetchApiWithSession } from '@/lib/server/session';
import type { PersonalContext, ReaderState, SaveReaderStateInput } from '@/lib/types/personalization';

export async function getPersonalContext(): Promise<PersonalContext> {
  return fetchApiWithSession<PersonalContext>('/me/context');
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
