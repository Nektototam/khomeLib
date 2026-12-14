export type ReaderType =
  | 'fb2-html'
  | 'epub-html'
  | 'plain-text'
  | 'pdf-placeholder'
  | 'unavailable';
export type ReaderStatus = 'ready' | 'fallback' | 'pending' | 'unavailable';

export type ReaderContent = {
  mime_type: 'text/plain' | 'text/html';
  text: string;
  html?: string | null;
  char_count: number;
  language: string | null;
  extraction_method: string | null;
};

export type ReaderChapter = {
  id: string;
  title: string;
  depth: number;
};

export type ReaderCurrentPlace = {
  label: string;
  hint: string | null;
  anchorId: string | null;
};

export type ReaderSavedPlace = {
  id: string;
  label: string;
  hint: string | null;
  anchorId: string | null;
  paragraphIndex?: number | null;
  charOffset?: number | null;
  chunkOffset: number | null;
  chunkLimit: number | null;
  createdAt: string;
};

export type ReaderResumeTarget = ReaderCurrentPlace & {
  href: string | null;
  paragraphIndex?: number | null;
  charOffset?: number | null;
};

export type ReaderPersonalCopy = {
  storage_scope: 'user-library';
  char_count: number;
  stored_at: string | null;
  last_accessed_at: string | null;
  deletion_supported: boolean;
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
  chapters: ReaderChapter[];
  personal_copy: ReaderPersonalCopy | null;
  status_message: string | null;
};
