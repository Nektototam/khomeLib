import type { ContentItemCardDto } from '@/lib/types/content-items';

const MATCH_FIELDS = [
  { label: 'название', pick: (item: ContentItemCardDto) => [item.title] },
  {
    label: 'оригинальное название',
    pick: (item: ContentItemCardDto) => [item.original_title ?? ''],
  },
  {
    label: 'автор',
    pick: (item: ContentItemCardDto) =>
      (item.contributors ?? []).map((contributor) => contributor.display_name),
  },
  { label: 'серия', pick: (item: ContentItemCardDto) => [item.series_name ?? ''] },
  { label: 'жанр', pick: (item: ContentItemCardDto) => item.genres ?? [] },
  { label: 'ключевые слова', pick: (item: ContentItemCardDto) => item.keywords ?? [] },
  { label: 'аннотация', pick: (item: ContentItemCardDto) => [item.summary ?? ''] },
  {
    label: 'идентификатор',
    pick: (item: ContentItemCardDto) =>
      (item.identifiers ?? []).map((identifier) => identifier.value),
  },
] as const;

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function tokenize(query: string): string[] {
  return Array.from(
    new Set(
      normalize(query)
        .split(/\s+/)
        .filter((token) => token.length >= 2),
    ),
  );
}

function matchesQuery(query: string, values: string[]): boolean {
  const normalizedQuery = normalize(query);
  const normalizedValues = values.map(normalize).filter(Boolean);

  if (normalizedValues.some((value) => value.includes(normalizedQuery))) {
    return true;
  }

  const tokens = tokenize(query);
  if (tokens.length === 0) {
    return false;
  }

  return tokens.some((token) => normalizedValues.some((value) => value.includes(token)));
}

export function buildCatalogExplainMatch(item: ContentItemCardDto, query: string): string | null {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) {
    return null;
  }

  const matchedFields = MATCH_FIELDS.filter((field) => matchesQuery(query, field.pick(item)))
    .map((field) => field.label)
    .slice(0, 3);

  if (matchedFields.length === 0) {
    return 'совпадение: библиотечные поля';
  }

  return `совпадение: ${matchedFields.join(', ')}`;
}
