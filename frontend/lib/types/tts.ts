export type TtsChapterState = 'ready' | 'processing' | 'pending';

export type TtsVoice = {
  voice_id: string;
  language_code: string;
  display_name: string;
  gender: string | null;
};

export type TtsConfig = {
  enabled: boolean;
  provider: string;
  model: string;
  voices_by_language: Record<string, TtsVoice[]>;
  monthly_chars_used: number;
  monthly_char_limit: number;
  month_key: string;
};

export type TtsChapterStatus = {
  chapter_idx: number;
  title: string;
  char_count: number;
  status: TtsChapterState;
  duration_ms: number | null;
};

export type TtsPlaybackState = {
  provider: string;
  voice_id: string | null;
  playback_rate: number;
  chapter_idx: number;
  position_ms: number;
  paragraph_idx: number;
  updated_at: string | null;
};

export type TtsBookStatus = {
  enabled: boolean;
  content_item_id: string;
  provider: string;
  language: string;
  selected_voice_id: string | null;
  has_cache: boolean;
  chapters: TtsChapterStatus[];
  playback_state: TtsPlaybackState | null;
  monthly_chars_used: number;
  monthly_char_limit: number;
};

export type TtsPrepareChapterResponse = {
  content_item_id: string;
  chapter_idx: number;
  voice_id: string;
  language: string;
  status: 'ready';
  cached: boolean;
  duration_ms: number;
  chars_billed: number;
  estimated_cost_usd: number;
  monthly_chars_used: number;
  monthly_char_limit: number;
};

export type TtsSyncEntry = {
  paragraph_idx: number;
  start_ms: number;
  end_ms: number;
};

export type TtsChapterSync = {
  content_item_id: string;
  chapter_idx: number;
  voice_id: string;
  entries: TtsSyncEntry[];
};

export type TtsPlaybackStateUpdateInput = {
  provider?: string;
  voice_id?: string | null;
  playback_rate: number;
  chapter_idx: number;
  position_ms: number;
  paragraph_idx: number;
};

export type TtsQuotaExceededDetails = {
  chars_required: number;
  chars_used: number;
  chars_remaining: number;
  monthly_limit: number;
  estimated_cost_usd: number;
};

export type TtsLocateInput = {
  excerpt?: string | null;
  toc_label?: string | null;
  fraction?: number | null;
};

export type TtsLocatedPosition = {
  content_item_id: string;
  chapter_idx: number;
  paragraph_idx: number;
  chapter_fraction: number;
  match_strategy: 'excerpt' | 'toc_label' | 'fraction' | 'default';
};
