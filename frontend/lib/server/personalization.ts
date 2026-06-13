import { fetchApiWithSession } from '@/lib/server/session';
import type { NoteListResponse } from '@/lib/types/notes';
import type {
  LyceumTrail,
  PersonalContext,
  PersonalCopy,
  PersonalFullTextSearchRequest,
  PersonalFullTextSearchResponse,
  ReaderContentWidth,
  ReaderFontFamily,
  ReaderLineHeight,
  ReaderPreferencesV1,
  ReaderState,
  ReaderTextScale,
  ReaderTheme,
  SaveReaderStateInput,
} from '@/lib/types/personalization';
import type { SelectionListResponse } from '@/lib/types/selections';

const READER_THEME_VALUES = ['light', 'sepia', 'dark'] as const;
const READER_FONT_FAMILY_VALUES = ['serif', 'sans'] as const;
const READER_TEXT_SCALE_VALUES = ['compact', 'default', 'relaxed'] as const;
const READER_LINE_HEIGHT_VALUES = ['compact', 'normal', 'relaxed'] as const;
const READER_CONTENT_WIDTH_VALUES = ['narrow', 'standard', 'wide'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickReaderPreferenceValue<TValue extends string>(
  value: unknown,
  allowedValues: readonly TValue[],
): TValue | undefined {
  return typeof value === 'string' && allowedValues.includes(value as TValue)
    ? (value as TValue)
    : undefined;
}

function extractReaderPreferenceSeed(
  viewPreferences: Record<string, unknown> | null | undefined,
): Partial<ReaderPreferencesV1> | null {
  const rawViewPreferences = viewPreferences ?? {};
  const rawCanonicalPreferences = isRecord(rawViewPreferences.reader_preferences_v1)
    ? rawViewPreferences.reader_preferences_v1
    : {};

  const theme = pickReaderPreferenceValue<ReaderTheme>(
    rawCanonicalPreferences.theme ?? rawViewPreferences.theme,
    READER_THEME_VALUES,
  );
  const fontFamily = pickReaderPreferenceValue<ReaderFontFamily>(
    rawCanonicalPreferences.font_family ?? rawViewPreferences.font_family,
    READER_FONT_FAMILY_VALUES,
  );
  const textScale = pickReaderPreferenceValue<ReaderTextScale>(
    rawCanonicalPreferences.text_scale ?? rawViewPreferences.text_scale,
    READER_TEXT_SCALE_VALUES,
  );
  const lineHeight = pickReaderPreferenceValue<ReaderLineHeight>(
    rawCanonicalPreferences.line_height ?? rawViewPreferences.line_height,
    READER_LINE_HEIGHT_VALUES,
  );
  const contentWidth = pickReaderPreferenceValue<ReaderContentWidth>(
    rawCanonicalPreferences.content_width ?? rawViewPreferences.content_width,
    READER_CONTENT_WIDTH_VALUES,
  );

  const seed: Partial<ReaderPreferencesV1> = {};
  if (theme) {
    seed.theme = theme;
  }
  if (fontFamily) {
    seed.font_family = fontFamily;
  }
  if (textScale) {
    seed.text_scale = textScale;
  }
  if (lineHeight) {
    seed.line_height = lineHeight;
  }
  if (contentWidth) {
    seed.content_width = contentWidth;
  }

  return Object.keys(seed).length > 0 ? seed : null;
}

export async function getPersonalContext(): Promise<PersonalContext> {
  return fetchApiWithSession<PersonalContext>('/me/context');
}

export async function getSavedSelection(): Promise<SelectionListResponse> {
  return fetchApiWithSession<SelectionListResponse>('/me/selection');
}

export async function getSavedNotes(): Promise<NoteListResponse> {
  return fetchApiWithSession<NoteListResponse>('/me/notes');
}

export async function getLatestReaderPreferenceSeed(
  currentContentItemId?: string,
): Promise<Partial<ReaderPreferencesV1> | null> {
  const context = await getPersonalContext();
  const seenContentItemIds = new Set<string>();

  for (const entry of [...context.continue_reading, ...context.recently_opened]) {
    if (entry.content_item_id === currentContentItemId) {
      continue;
    }

    if (seenContentItemIds.has(entry.content_item_id)) {
      continue;
    }
    seenContentItemIds.add(entry.content_item_id);

    const seed = extractReaderPreferenceSeed(entry.view_preferences);
    if (seed) {
      return seed;
    }
  }

  return null;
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
