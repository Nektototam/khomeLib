export type ContentType = 'book' | 'document';

export type PrimaryFileDto = {
  id: string;
  media_format: string;
  storage_root_id: string;
};

export type FacetBucketDto = {
  value: string;
  label: string;
  count: number;
};

export type ContentItemsFacetsDto = {
  authors: FacetBucketDto[];
  series: FacetBucketDto[];
  genres: FacetBucketDto[];
  years: FacetBucketDto[];
  languages: FacetBucketDto[];
  formats: FacetBucketDto[];
};

export type ContentItemCardDto = {
  id: string;
  content_type: ContentType;
  title: string;
  original_title?: string | null;
  language: string | null;
  publication_year: number | null;
  summary: string | null;
  has_text: boolean;
  has_cover: boolean;
  metadata_quality: string;
  contributors?: Array<{ person_id: string; display_name: string; role: string }>;
  genres?: string[];
  keywords?: string[];
  series_name?: string | null;
  series_position?: number | null;
  identifiers?: Array<{ scheme: string; value: string }>;
  file_size_bytes?: number | null;
  page_count?: number | null;
  search_scope: 'catalog-metadata';
  primary_file: PrimaryFileDto | null;
  cover_url: string | null;
};

export type ContentFileDto = {
  id: string;
  storage_root_id: string;
  file_name: string;
  media_format: string | null;
  mime_type: string | null;
  is_primary: boolean;
  is_available: boolean;
};

export type ContentItemDetailDto = {
  id: string;
  content_type: ContentType;
  title: string;
  original_title?: string | null;
  language?: string | null;
  publication_year?: number | null;
  summary: string | null;
  annotation: string | null;
  description: string | null;
  metadata_quality: string;
  contributors: Array<{ person_id: string; display_name: string; role: string }>;
  genres: string[];
  keywords: string[];
  series_name?: string | null;
  series_position?: number | null;
  source_language?: string | null;
  publisher?: string | null;
  identifiers?: Array<{ scheme: string; value: string }>;
  file_size_bytes?: number | null;
  page_count?: number | null;
  raw_publication_date?: string | null;
  raw_metadata_excerpt?: Record<string, unknown> | null;
  search_scope: 'catalog-metadata';
  book_details: Record<string, unknown> | null;
  document_details: Record<string, unknown> | null;
  files: ContentFileDto[];
};

export type TextStatusDto = {
  content_item_id: string;
  has_text: boolean;
  prepared_segment_count: number;
  chunk_count: number;
  embedding_status: 'not-indexed' | 'pending' | 'ready' | 'error' | 'partial';
  text_storage_strategy: 'metadata-only';
};

export type SemanticSearchResultDto = {
  content_item_id: string;
  title: string;
  content_type: ContentType;
  source_file_id: string | null;
  chunk_id: string;
  semantic_score: number;
  reason: string;
  snippet: string | null;
  locator: Record<string, unknown>;
};

export type SemanticSearchResponse = {
  items: SemanticSearchResultDto[];
  total: number;
  query: string;
};

export type PaginatedResponse<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};

export type PaginatedContentItemsResponse = PaginatedResponse<ContentItemCardDto> & {
  facets: ContentItemsFacetsDto;
};
