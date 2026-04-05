import type { ContentType } from '@/lib/types/content-items';
import { fetchApi } from '@/lib/api/client';
import type {
  ContentFileDto,
  ContentItemCardDto,
  ContentItemDetailDto,
  PaginatedResponse,
  SemanticSearchResponse,
  TextStatusDto,
} from '@/lib/types/content-items';

export async function listContentItems(params: {
  q?: string;
  author?: string;
  contentType?: ContentType;
  language?: string;
  mediaFormat?: string;
  hasText?: boolean;
  metadataQuality?: 'raw' | 'normalized' | 'verified';
  limit: number;
  offset: number;
}): Promise<PaginatedResponse<ContentItemCardDto>> {
  const searchParams = new URLSearchParams();
  if (params.q?.trim()) {
    searchParams.set('q', params.q.trim());
  }
  if (params.author?.trim()) {
    searchParams.set('author', params.author.trim());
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

  return fetchApi<PaginatedResponse<ContentItemCardDto>>(`/content-items?${searchParams.toString()}`);
}

export async function getContentItemDetail(contentItemId: string): Promise<ContentItemDetailDto> {
  return fetchApi<ContentItemDetailDto>(`/content-items/${contentItemId}`);
}

export async function getContentItemFiles(contentItemId: string): Promise<ContentFileDto[]> {
  return fetchApi<ContentFileDto[]>(`/content-items/${contentItemId}/files`);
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
