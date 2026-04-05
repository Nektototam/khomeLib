import type { UserSummary } from '@/lib/types/auth';

export type ReaderState = {
  content_item_id: string;
  content_item_title: string | null;
  progress_percent: number;
  current_locator: Record<string, unknown>;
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
  prepared_segment_count: number;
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
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences?: Record<string, unknown>;
};
