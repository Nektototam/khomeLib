import { fetchApi, fetchApiByUrl } from '@/lib/api/client';
import type {
  ContentType,
  ContentFileDto,
  ContentItemDetailDto,
  DownloadOfferListResponse,
  PaginatedContentItemsResponse,
  PrepareContentFileExportRequest,
  PrepareContentFileExportResponse,
  SemanticSearchResponse,
  TextStatusDto,
} from '@/lib/types/content-items';

const INTERNAL_CONTENT_PROXY_PREFIX = '/api/internal/content-proxy';

function fetchContentApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (typeof globalThis.window === 'undefined') {
    return fetchApi<T>(path, init);
  }

  return fetchApiByUrl<T>(`${INTERNAL_CONTENT_PROXY_PREFIX}${path}`, init);
}

export async function listContentItems(params: {
  q?: string;
  author?: string;
  series?: string;
  genre?: string;
  publicationYear?: number;
  contentType?: ContentType;
  language?: string;
  mediaFormat?: string;
  hasText?: boolean;
  metadataQuality?: 'raw' | 'normalized' | 'verified';
  limit: number;
  offset: number;
}): Promise<PaginatedContentItemsResponse> {
  const searchParams = new URLSearchParams();
  if (params.q?.trim()) {
    searchParams.set('q', params.q.trim());
  }
  if (params.author?.trim()) {
    searchParams.set('author', params.author.trim());
  }
  if (params.series?.trim()) {
    searchParams.set('series', params.series.trim());
  }
  if (params.genre?.trim()) {
    searchParams.set('genre', params.genre.trim());
  }
  if (typeof params.publicationYear === 'number' && Number.isFinite(params.publicationYear)) {
    searchParams.set('publication_year', String(params.publicationYear));
  }
  if (params.contentType) {
    searchParams.set('content_type', params.contentType);
  }
  if (params.language?.trim()) {
    searchParams.set('language', params.language.trim());
  }
  if (params.mediaFormat?.trim()) {
    searchParams.set('media_format', params.mediaFormat.trim());
  }
  if (typeof params.hasText === 'boolean') {
    searchParams.set('has_text', String(params.hasText));
  }
  if (params.metadataQuality) {
    searchParams.set('metadata_quality', params.metadataQuality);
  }
  searchParams.set('limit', String(params.limit));
  searchParams.set('offset', String(params.offset));

  return fetchApi<PaginatedContentItemsResponse>(`/content-items?${searchParams.toString()}`);
}

export async function getContentItemDetail(contentItemId: string): Promise<ContentItemDetailDto> {
  return fetchApi<ContentItemDetailDto>(`/content-items/${contentItemId}`);
}

export async function getContentItemFiles(contentItemId: string): Promise<ContentFileDto[]> {
  return fetchApi<ContentFileDto[]>(`/content-items/${contentItemId}/files`);
}

export async function getContentFileDownloadOffers(
  contentFileId: string,
): Promise<DownloadOfferListResponse> {
  return fetchContentApi<DownloadOfferListResponse>(
    `/content-files/${contentFileId}/downloads`,
  );
}

export async function prepareContentFileExport(
  contentFileId: string,
  payload: PrepareContentFileExportRequest,
): Promise<PrepareContentFileExportResponse> {
  return fetchContentApi<PrepareContentFileExportResponse>(
    `/content-files/${contentFileId}/exports`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function getContentItemTextStatus(contentItemId: string): Promise<TextStatusDto> {
  return fetchApi<TextStatusDto>(`/content-items/${contentItemId}/text-status`);
}

export async function searchSemanticContent(params: {
  query: string;
  limit?: number;
}): Promise<SemanticSearchResponse> {
  return fetchApi<SemanticSearchResponse>('/search/semantic', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: params.query,
      limit: params.limit ?? 4,
    }),
  });
}
