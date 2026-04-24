import type { UserSummary } from '@/lib/types/auth';

export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFontFamily = 'serif' | 'sans';
export type ReaderTextScale = 'compact' | 'default' | 'relaxed';
export type ReaderLineHeight = 'compact' | 'normal' | 'relaxed';
export type ReaderContentWidth = 'narrow' | 'standard' | 'wide';

export type ReaderPreferencesV1 = {
  theme: ReaderTheme;
  font_family: ReaderFontFamily;
  text_scale: ReaderTextScale;
  line_height: ReaderLineHeight;
  content_width: ReaderContentWidth;
};

export type ReaderLocator = {
  anchor_id?: string | null;
  navigation_mode?: string | null;
  navigation_label?: string | null;
  navigation_hint?: string | null;
  paragraph_index?: number | null;
  char_offset?: number | null;
  chunk_offset?: number | null;
  chunk_limit?: number | null;
  reader_type?: string | null;
  [key: string]: unknown;
};

export type ReaderState = {
  content_item_id: string;
  content_item_title: string | null;
  progress_percent: number;
  current_locator: ReaderLocator;
  current_place_label: string | null;
  current_place_hint: string | null;
  has_meaningful_progress: boolean;
  first_opened_at: string | null;
  last_opened_at: string | null;
  completed_at: string | null;
  open_count: number;
  view_preferences: Record<string, unknown>;
};

export type PersonalCopy = {
  content_item_id: string;
  source_file_id: string | null;
  storage_scope: 'user-library';
  availability_status: 'absent' | 'ready' | 'stale' | 'error';
  can_search_full_text: boolean;
  char_count: number;
  stored_at: string | null;
  last_accessed_at: string | null;
};

export type PersonalFullTextSearchRequest = {
  query: string;
  limit?: number;
  offset?: number;
};

export type PersonalFullTextSearchHit = {
  content_item_id: string;
  content_item_title: string;
  snippet: string;
  match_count: number;
  locator: Record<string, unknown>;
  storage_scope: 'user-library';
  source: 'personal-full-text';
  availability_status: 'ready' | 'stale';
};

export type PersonalFullTextSearchResponse = {
  query: string;
  total: number;
  limit: number;
  offset: number;
  search_scope: 'personal-full-text';
  items: PersonalFullTextSearchHit[];
};

export type PersonalContext = {
  user: UserSummary;
  continue_reading: ReaderState[];
  recently_opened: ReaderState[];
  admin_capabilities?: {
    can_access_admin: boolean;
  } | null;
};

export type SaveReaderStateInput = {
  current_locator: ReaderLocator;
  progress_percent: number;
  view_preferences?: Record<string, unknown>;
};

export type LyceumTrailMode = 'book' | 'passage';

export type LyceumTrailEntry = {
  id: string;
  mode: LyceumTrailMode;
  content_item_id: string | null;
  title: string | null;
  fragment: string | null;
  place_label: string | null;
  place_hint: string | null;
  question: string;
  answer: string;
  source_titles: string[];
  source_session_id: string | null;
  source_message_id: string;
  created_at: string;
  saved_at: string | null;
};

export type LyceumTrail = {
  recent: LyceumTrailEntry[];
  saved: LyceumTrailEntry[];
};

export type RecordLyceumTrailEntryInput = {
  mode: LyceumTrailMode;
  content_item_id?: string | null;
  title?: string | null;
  fragment?: string | null;
  place_label?: string | null;
  place_hint?: string | null;
  question: string;
  answer: string;
  source_titles?: string[];
  source_session_id?: string | null;
  source_message_id: string;
};
