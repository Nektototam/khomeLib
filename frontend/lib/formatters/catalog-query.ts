import type { ContentType } from '@/lib/types/content-items';

const DEFAULT_LIMIT = 20;

const CONTENT_TYPE_VALUES = ['book', 'document'] as const;
const METADATA_QUALITY_VALUES = ['raw', 'normalized', 'verified'] as const;
const HAS_TEXT_VALUES = ['true', 'false'] as const;
const VIEW_MODE_VALUES = ['compact', 'comfortable', 'table'] as const;
const PREVIEW_MODE_VALUES = ['off', 'split'] as const;
const GROUPING_MODE_VALUES = ['auto', 'author', 'list'] as const;

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentType, string>;

const metadataQualityLabelMap = {
  raw: 'raw',
  normalized: 'normalized',
  verified: 'verified',
} satisfies Record<(typeof METADATA_QUALITY_VALUES)[number], string>;

const viewModeLabelMap = {
  compact: 'компактный список',
  comfortable: 'подробный список',
  table: 'подробный список',
} as const;

const previewModeLabelMap = {
  off: 'без боковой панели',
  split: 'панель справа',
} as const;

export type CatalogActiveFilter = {
  key:
    | 'contentType'
    | 'author'
    | 'series'
    | 'genre'
    | 'publicationYear'
    | 'language'
    | 'mediaFormat'
    | 'hasText'
    | 'metadataQuality';
  label: string;
  value: string;
};

export type CatalogContentTypeFilter = '' | ContentType;
export type CatalogMetadataQualityFilter = '' | (typeof METADATA_QUALITY_VALUES)[number];
export type CatalogHasTextFilter = '' | (typeof HAS_TEXT_VALUES)[number];
export type CatalogViewMode = (typeof VIEW_MODE_VALUES)[number];
export type CatalogPreviewMode = (typeof PREVIEW_MODE_VALUES)[number];
export type CatalogGroupingMode = (typeof GROUPING_MODE_VALUES)[number];

export type CatalogSearchParams = {
  q: string;
  author: string;
  series: string;
  genre: string;
  publicationYear: string;
  limit: number;
  offset: number;
  contentType: CatalogContentTypeFilter;
  language: string;
  mediaFormat: string;
  hasText: CatalogHasTextFilter;
  metadataQuality: CatalogMetadataQualityFilter;
  viewMode: CatalogViewMode;
  previewMode: CatalogPreviewMode;
  groupingMode: CatalogGroupingMode;
  selected: string;
};

export function hasCatalogAuthorSelection(params: Pick<CatalogSearchParams, 'author'>): boolean {
  return params.author.trim().length > 0;
}

export function getDefaultCatalogSearchParams(): CatalogSearchParams {
  return {
    q: '',
    author: '',
    series: '',
    genre: '',
    publicationYear: '',
    limit: DEFAULT_LIMIT,
    offset: 0,
    contentType: '',
    language: '',
    mediaFormat: '',
    hasText: '',
    metadataQuality: '',
    viewMode: 'compact',
    previewMode: 'off',
    groupingMode: 'auto',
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
  const series = pickFirst(raw.series)?.trim() ?? defaults.series;
  const genre = pickFirst(raw.genre)?.trim() ?? defaults.genre;
  const publicationYear = pickFirst(raw.publication_year)?.trim() ?? defaults.publicationYear;
  const limit = Math.max(1, parseInteger(pickFirst(raw.limit), defaults.limit));
  const offset = Math.max(0, parseInteger(pickFirst(raw.offset), defaults.offset));
  const contentType = parseEnumValue(pickFirst(raw.content_type), CONTENT_TYPE_VALUES);
  const language = pickFirst(raw.language)?.trim() ?? defaults.language;
  const mediaFormat = pickFirst(raw.media_format)?.trim() ?? defaults.mediaFormat;
  const hasText = parseEnumValue(pickFirst(raw.has_text), HAS_TEXT_VALUES);
  const metadataQuality = parseEnumValue(pickFirst(raw.metadata_quality), METADATA_QUALITY_VALUES);
  const parsedViewMode = parseEnumValue(pickFirst(raw.view), VIEW_MODE_VALUES);
  const normalizedViewMode = parsedViewMode === 'table' ? 'comfortable' : parsedViewMode;
  const viewMode = (normalizedViewMode || defaults.viewMode) as CatalogViewMode;
  const previewMode = (parseEnumValue(pickFirst(raw.preview), PREVIEW_MODE_VALUES) ||
    defaults.previewMode) as CatalogPreviewMode;
  const groupingMode = (parseEnumValue(pickFirst(raw.group), GROUPING_MODE_VALUES) ||
    defaults.groupingMode) as CatalogGroupingMode;
  const selected = pickFirst(raw.selected)?.trim() ?? defaults.selected;

  return {
    q,
    author,
    series,
    genre,
    publicationYear,
    limit,
    offset,
    contentType,
    language,
    mediaFormat,
    hasText,
    metadataQuality,
    viewMode,
    previewMode,
    groupingMode,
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
  if (next.series.trim()) {
    params.set('series', next.series.trim());
  }
  if (next.genre.trim()) {
    params.set('genre', next.genre.trim());
  }
  if (next.publicationYear.trim()) {
    params.set('publication_year', next.publicationYear.trim());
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
  if (next.viewMode !== 'compact') {
    params.set('view', next.viewMode);
  }
  if (next.previewMode !== 'off') {
    params.set('preview', next.previewMode);
  }
  if (next.groupingMode !== 'auto') {
    params.set('group', next.groupingMode);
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

export function getActiveCatalogFilters(params: CatalogSearchParams): CatalogActiveFilter[] {
  const filters: CatalogActiveFilter[] = [];

  if (params.contentType) {
    filters.push({
      key: 'contentType',
      label: 'Тип',
      value: contentTypeLabelMap[params.contentType],
    });
  }
  if (params.author) {
    filters.push({ key: 'author', label: 'Автор', value: params.author });
  }
  if (params.series) {
    filters.push({ key: 'series', label: 'Серия', value: params.series });
  }
  if (params.genre) {
    filters.push({ key: 'genre', label: 'Жанр', value: params.genre });
  }
  if (params.publicationYear) {
    filters.push({ key: 'publicationYear', label: 'Год', value: params.publicationYear });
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

export function getCatalogViewModeLabel(viewMode: CatalogViewMode): string {
  return viewModeLabelMap[viewMode];
}

export function getCatalogPreviewModeLabel(previewMode: CatalogPreviewMode): string {
  return previewModeLabelMap[previewMode];
}

export function hasCatalogAuthorGroupingChoice(params: CatalogSearchParams): boolean {
  return params.author.trim().length > 0 && params.viewMode !== 'table';
}

export function shouldUseAuthorBibliographyMode(params: CatalogSearchParams): boolean {
  if (params.viewMode === 'table' || params.author.trim().length === 0) {
    return false;
  }

  return params.groupingMode !== 'list';
}

export function getCatalogFilterResetChanges(
  key: CatalogActiveFilter['key'],
): Omit<Partial<CatalogSearchParams>, 'selected'> & { selected?: string | null } {
  switch (key) {
    case 'contentType':
      return { contentType: '', offset: 0, selected: null };
    case 'author':
      return { author: '', offset: 0, selected: null };
    case 'series':
      return { series: '', offset: 0, selected: null };
    case 'genre':
      return { genre: '', offset: 0, selected: null };
    case 'publicationYear':
      return { publicationYear: '', offset: 0, selected: null };
    case 'language':
      return { language: '', offset: 0, selected: null };
    case 'mediaFormat':
      return { mediaFormat: '', offset: 0, selected: null };
    case 'hasText':
      return { hasText: '', offset: 0, selected: null };
    case 'metadataQuality':
      return { metadataQuality: '', offset: 0, selected: null };
    default:
      return { offset: 0, selected: null };
  }
}
