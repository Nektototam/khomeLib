import type { ContentType } from '@/lib/types/content-items';

const DEFAULT_LIMIT = 20;

const CONTENT_TYPE_VALUES = ['book', 'document'] as const;
const METADATA_QUALITY_VALUES = ['raw', 'normalized', 'verified'] as const;
const HAS_TEXT_VALUES = ['true', 'false'] as const;

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentType, string>;

const metadataQualityLabelMap = {
  raw: 'raw',
  normalized: 'normalized',
  verified: 'verified',
} satisfies Record<(typeof METADATA_QUALITY_VALUES)[number], string>;

export type CatalogContentTypeFilter = '' | ContentType;
export type CatalogMetadataQualityFilter = '' | (typeof METADATA_QUALITY_VALUES)[number];
export type CatalogHasTextFilter = '' | (typeof HAS_TEXT_VALUES)[number];

export type CatalogSearchParams = {
  q: string;
  author: string;
  limit: number;
  offset: number;
  contentType: CatalogContentTypeFilter;
  language: string;
  mediaFormat: string;
  hasText: CatalogHasTextFilter;
  metadataQuality: CatalogMetadataQualityFilter;
  selected: string;
};

export function getDefaultCatalogSearchParams(): CatalogSearchParams {
  return {
    q: '',
    author: '',
    limit: DEFAULT_LIMIT,
    offset: 0,
    contentType: '',
    language: '',
    mediaFormat: '',
    hasText: '',
    metadataQuality: '',
    selected: '',
  };
}

function pickFirst(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }

  return parsed;
}

function parseEnumValue<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
): T | '' {
  if (!value) {
    return '';
  }

  const normalized = value.trim().toLowerCase();
  return allowed.includes(normalized as T) ? (normalized as T) : '';
}

export function normalizeCatalogSearchParams(
  raw: Record<string, string | string[] | undefined>,
): CatalogSearchParams {
  const defaults = getDefaultCatalogSearchParams();
  const q = pickFirst(raw.q)?.trim() ?? defaults.q;
  const author = pickFirst(raw.author)?.trim() ?? defaults.author;
  const limit = Math.max(1, parseInteger(pickFirst(raw.limit), defaults.limit));
  const offset = Math.max(0, parseInteger(pickFirst(raw.offset), defaults.offset));
  const contentType = parseEnumValue(pickFirst(raw.content_type), CONTENT_TYPE_VALUES);
  const language = pickFirst(raw.language)?.trim() ?? defaults.language;
  const mediaFormat = pickFirst(raw.media_format)?.trim() ?? defaults.mediaFormat;
  const hasText = parseEnumValue(pickFirst(raw.has_text), HAS_TEXT_VALUES);
  const metadataQuality = parseEnumValue(
    pickFirst(raw.metadata_quality),
    METADATA_QUALITY_VALUES,
  );
  const selected = pickFirst(raw.selected)?.trim() ?? defaults.selected;

  return {
    q,
    author,
    limit,
    offset,
    contentType,
    language,
    mediaFormat,
    hasText,
    metadataQuality,
    selected,
  };
}

export function buildCatalogHref(
  current: CatalogSearchParams,
  changes: Omit<Partial<CatalogSearchParams>, 'selected'> & { selected?: string | null },
): string {
  const defaults = getDefaultCatalogSearchParams();
  const next = {
    ...defaults,
    ...current,
    ...changes,
  };
  const params = new URLSearchParams();

  if (next.q) {
    params.set('q', next.q);
  }
  if (next.author.trim()) {
    params.set('author', next.author.trim());
  }
  if (next.limit !== DEFAULT_LIMIT) {
    params.set('limit', String(next.limit));
  }
  if (next.offset > 0) {
    params.set('offset', String(next.offset));
  }
  if (next.contentType) {
    params.set('content_type', next.contentType);
  }
  if (next.language.trim()) {
    params.set('language', next.language.trim());
  }
  if (next.mediaFormat.trim()) {
    params.set('media_format', next.mediaFormat.trim());
  }
  if (next.hasText) {
    params.set('has_text', next.hasText);
  }
  if (next.metadataQuality) {
    params.set('metadata_quality', next.metadataQuality);
  }
  if (next.selected) {
    params.set('selected', next.selected);
  }

  const query = params.toString();
  return query ? `/catalog?${query}` : '/catalog';
}

export function getPageNumber(offset: number, limit: number): number {
  return Math.floor(offset / limit) + 1;
}

export function getActiveCatalogFilters(
  params: CatalogSearchParams,
): Array<{ key: string; label: string; value: string }> {
  const filters: Array<{ key: string; label: string; value: string }> = [];

  if (params.contentType) {
    filters.push({ key: 'contentType', label: 'Тип', value: contentTypeLabelMap[params.contentType] });
  }
  if (params.author) {
    filters.push({ key: 'author', label: 'Автор', value: params.author });
  }
  if (params.language) {
    filters.push({ key: 'language', label: 'Язык', value: params.language.toUpperCase() });
  }
  if (params.mediaFormat) {
    filters.push({ key: 'mediaFormat', label: 'Формат', value: params.mediaFormat.toUpperCase() });
  }
  if (params.hasText) {
    filters.push({
      key: 'hasText',
      label: 'Текст',
      value: params.hasText === 'true' ? 'Готов к чтению' : 'Без текстового слоя',
    });
  }
  if (params.metadataQuality) {
    filters.push({
      key: 'metadataQuality',
      label: 'Метаданные',
      value: metadataQualityLabelMap[params.metadataQuality],
    });
  }

  return filters;
}
