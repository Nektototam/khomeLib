export type ReaderType = 'fb2-html' | 'epub-html' | 'plain-text' | 'pdf-placeholder' | 'unavailable';
export type ReaderStatus = 'ready' | 'fallback' | 'pending' | 'unavailable';

export type ReaderContent = {
  mime_type: 'text/plain';
  text: string;
  char_count: number;
  language: string | null;
  extraction_method: string | null;
};

export type ReaderChunkPage = {
  chunk_index: number;
  section_label: string | null;
  chunk_text: string;
  char_start: number | null;
  char_end: number | null;
};

export type ReaderLocatorSeed = {
  chunk_index: number;
  label: string | null;
  char_start: number | null;
  char_end: number | null;
  locator: Record<string, unknown>;
};

export type ReaderChapter = {
  id: string;
  title: string;
  locator_seed_index: number | null;
};

export type ReaderDescriptor = {
  content_item_id: string;
  title: string;
  reader_type: ReaderType;
  reader_status: ReaderStatus;
  source_file_id: string | null;
  source_format: string | null;
  has_text: boolean;
  content_text_id: string | null;
  content: ReaderContent | null;
  chunks: ReaderChunkPage[];
  total_chunks: number;
  chunk_offset: number;
  chunk_limit: number;
  locator_seeds: ReaderLocatorSeed[];
  chapters: ReaderChapter[];
  status_message: string | null;
};