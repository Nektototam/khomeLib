import type { ContentItemCardDto } from '@/lib/types/content-items';

export type CatalogSeriesGroup = {
  key: string;
  title: string;
  workGroups: CatalogWorkGroup[];
  itemsCount: number;
  isSeries: boolean;
  hasNumberedItems: boolean;
};

export type CatalogLanguageGroup = {
  key: string;
  title: string;
  itemsCount: number;
  seriesGroups: CatalogSeriesGroup[];
};

export type CatalogWorkGroup = {
  key: string;
  canonicalTitle: string;
  representativeItem: ContentItemCardDto;
  editions: CatalogEditionGroup[];
  items: ContentItemCardDto[];
};

export type CatalogEditionGroup = {
  key: string;
  title: string;
  representativeItem: ContentItemCardDto;
  items: ContentItemCardDto[];
};

export type CatalogEditionFact = {
  key: string;
  label: string;
  hint?: string;
};

const languageLabelMap: Record<string, string> = {
  ru: 'Русский',
  en: 'English',
  uk: 'Українська',
  be: 'Беларуская',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
};

const genreLabelMap: Record<string, string> = {
  philosophy: 'Философия',
  essay: 'Эссе',
  fiction: 'Художественная литература',
  nonfiction: 'Нон-фикшн',
  fantasy: 'Фэнтези',
  science: 'Наука',
  history: 'История',
  biography: 'Биография',
  memoir: 'Мемуары',
  detective: 'Детектив',
  thriller: 'Триллер',
  poetry: 'Поэзия',
  sf: 'Научная фантастика',
};

function humanizeLooseValue(value: string): string {
  const normalized = value.trim();
  if (!normalized) {
    return '';
  }

  const lowerCased = normalized.toLowerCase().replace(/[_-]+/g, ' ');
  return lowerCased.charAt(0).toUpperCase() + lowerCased.slice(1);
}

export function formatFileSize(fileSizeBytes: number | null | undefined): string | null {
  if (typeof fileSizeBytes !== 'number' || !Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return null;
  }

  if (fileSizeBytes >= 1024 * 1024) {
    return `${(fileSizeBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} МБ`;
  }

  return `${Math.max(1, Math.round(fileSizeBytes / 1024))} КБ`;
}

export function getPrimaryAuthors(item: ContentItemCardDto): string[] {
  const contributors = item.contributors ?? [];
  const authors = contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : contributors;
  return visibleContributors.map((contributor) => contributor.display_name).filter(Boolean);
}

export function getContributorsByRole(item: ContentItemCardDto, role: string): string[] {
  return (item.contributors ?? [])
    .filter((contributor) => contributor.role === role)
    .map((contributor) => contributor.display_name)
    .filter(Boolean);
}

export function getTranslatorLine(item: ContentItemCardDto): string | null {
  const translators = getContributorsByRole(item, 'translator');
  if (translators.length === 0) {
    return null;
  }

  return `пер. ${translators.join(', ')}`;
}

export function getMediaFormatLabel(item: ContentItemCardDto): string | null {
  const mediaFormat = item.primary_file?.media_format?.trim();
  if (!mediaFormat) {
    return null;
  }

  return mediaFormat.toUpperCase();
}

function normalizeTitleForGrouping(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const normalized = value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[«»“”„‟"'`´]+/g, ' ')
    .replace(/[()\[\]{}:;!?.,/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return normalized || null;
}

function getNormalizedIdentifierKeys(item: ContentItemCardDto): string[] {
  return (item.identifiers ?? [])
    .map((identifier) => {
      const scheme = identifier.scheme.trim().toLowerCase();
      const value = identifier.value.trim().toLowerCase();
      return scheme && value ? `${scheme}:${value}` : null;
    })
    .filter((value): value is string => Boolean(value));
}

export function formatSeriesPosition(position: number | null | undefined): string | null {
  if (typeof position !== 'number' || !Number.isFinite(position)) {
    return null;
  }

  return Number.isInteger(position) ? String(position) : position.toFixed(1).replace(/\.0$/, '');
}

function sortItems(items: ContentItemCardDto[]): ContentItemCardDto[] {
  return [...items].sort((left, right) => {
    const leftPosition =
      typeof left.series_position === 'number' ? left.series_position : Number.POSITIVE_INFINITY;
    const rightPosition =
      typeof right.series_position === 'number' ? right.series_position : Number.POSITIVE_INFINITY;

    if (leftPosition !== rightPosition) {
      return leftPosition - rightPosition;
    }

    const leftYear = left.publication_year ?? Number.POSITIVE_INFINITY;
    const rightYear = right.publication_year ?? Number.POSITIVE_INFINITY;

    if (leftYear !== rightYear) {
      return leftYear - rightYear;
    }

    return left.title.localeCompare(right.title, 'ru');
  });
}

export function getLanguageGroupTitle(language: string | null): string {
  if (!language?.trim()) {
    return 'Язык не указан';
  }

  return languageLabelMap[language.trim().toLowerCase()] ?? humanizeLooseValue(language);
}

export function formatGenreLabel(genre: string): string {
  return genreLabelMap[genre.trim().toLowerCase()] ?? humanizeLooseValue(genre);
}

export function getGenreLabel(item: ContentItemCardDto): string | null {
  if (!item.genres || item.genres.length === 0) {
    return null;
  }

  return item.genres.slice(0, 2).map(formatGenreLabel).join(', ');
}

export function formatItemCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} книга`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} книги`;
  }

  return `${count} книг`;
}

export function formatVariantCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} вариант`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} варианта`;
  }

  return `${count} вариантов`;
}

export function formatEditionCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} издание`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} издания`;
  }

  return `${count} изданий`;
}

function formatWorkYearSummary(items: ContentItemCardDto[]): string | null {
  const years = Array.from(
    new Set(
      items
        .map((item) => item.publication_year)
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value)),
    ),
  ).sort((left, right) => left - right);

  if (years.length === 0) {
    return null;
  }

  if (years.length === 1) {
    return String(years[0]);
  }

  return `${years[0]}–${years[years.length - 1]}`;
}

function formatTranslatorSummary(items: ContentItemCardDto[]): string | null {
  const translators = Array.from(
    new Set(items.flatMap((item) => getContributorsByRole(item, 'translator'))),
  );
  if (translators.length === 0) {
    return null;
  }

  if (translators.length === 1) {
    return `пер. ${translators[0]}`;
  }

  return `${translators.length} перевода`;
}

function buildEditionLabel(item: ContentItemCardDto): string {
  if (item.publication_year) {
    return `Издание ${item.publication_year}`;
  }

  const languageLabel = getLanguageGroupTitle(item.language ?? null);
  if (languageLabel !== 'Язык не указан') {
    return `Издание · ${languageLabel}`;
  }

  return 'Издание';
}

export function buildVariantSelectionLabel(item: ContentItemCardDto): string {
  const labelParts = [
    getMediaFormatLabel(item),
    formatFileSize(item.file_size_bytes),
    item.publication_year ? String(item.publication_year) : null,
    getTranslatorLine(item),
  ].filter((part): part is string => Boolean(part));

  if (labelParts.length === 0) {
    return `Выбрать вариант «${item.title}»`;
  }

  return `Выбрать вариант «${item.title}» (${labelParts.join(', ')})`;
}

function getUniqueStrings(values: Array<string | null | undefined>): string[] {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value?.trim()))));
}

function formatCompactCount(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} ${one}`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} ${few}`;
  }

  return `${count} ${many}`;
}

export function buildEditionFacts(editionGroup: CatalogEditionGroup): CatalogEditionFact[] {
  const languageLabel = getLanguageGroupTitle(editionGroup.representativeItem.language ?? null);
  const translators = getUniqueStrings(
    editionGroup.items.flatMap((item) => getContributorsByRole(item, 'translator')),
  );
  const formats = getUniqueStrings(editionGroup.items.map((item) => getMediaFormatLabel(item)));

  const facts: Array<CatalogEditionFact | null> = [
    languageLabel !== 'Язык не указан'
      ? {
          key: 'language',
          label: languageLabel,
          hint: `Язык издания: ${languageLabel}`,
        }
      : null,
    editionGroup.representativeItem.publication_year
      ? {
          key: 'year',
          label: String(editionGroup.representativeItem.publication_year),
          hint: `Год издания: ${editionGroup.representativeItem.publication_year}`,
        }
      : null,
    translators.length > 0
      ? {
          key: 'translators',
          label: formatCompactCount(translators.length, 'пер.', 'пер.', 'пер.'),
          hint: `Перевод${translators.length > 1 ? 'ы' : ''}: ${translators.join(', ')}`,
        }
      : null,
    formats.length === 1
      ? {
          key: 'format',
          label: formats[0],
          hint: `Формат файла: ${formats[0]}`,
        }
      : formats.length > 1
        ? {
            key: 'formats',
            label: formatCompactCount(formats.length, 'формат', 'формата', 'форматов'),
            hint: `Форматы файлов: ${formats.join(', ')}`,
          }
        : null,
  ];

  return facts.filter((fact): fact is CatalogEditionFact => Boolean(fact));
}

export function buildEditionInfoContent(editionGroup: CatalogEditionGroup): string {
  const languageLabel = getLanguageGroupTitle(editionGroup.representativeItem.language ?? null);
  const year = editionGroup.representativeItem.publication_year;
  const translators = getUniqueStrings(
    editionGroup.items.flatMap((item) => getContributorsByRole(item, 'translator')),
  );
  const formats = getUniqueStrings(editionGroup.items.map((item) => getMediaFormatLabel(item)));

  return [
    languageLabel !== 'Язык не указан' ? `Язык: ${languageLabel}.` : null,
    year ? `Год: ${year}.` : null,
    translators.length > 0
      ? `Перевод${translators.length > 1 ? 'ы' : ''}: ${translators.join(', ')}.`
      : null,
    formats.length > 0 ? `Форматы: ${formats.join(', ')}.` : null,
    `${formatVariantCount(editionGroup.items.length)} внутри этого издания.`,
  ]
    .filter((part): part is string => Boolean(part))
    .join(' ');
}

function sortSeriesGroups(left: CatalogSeriesGroup, right: CatalogSeriesGroup): number {
  if (left.isSeries !== right.isSeries) {
    return left.isSeries ? -1 : 1;
  }

  const leftFirstPosition =
    left.workGroups[0]?.representativeItem.series_position ?? Number.POSITIVE_INFINITY;
  const rightFirstPosition =
    right.workGroups[0]?.representativeItem.series_position ?? Number.POSITIVE_INFINITY;

  if (leftFirstPosition !== rightFirstPosition) {
    return leftFirstPosition - rightFirstPosition;
  }

  return left.title.localeCompare(right.title, 'ru');
}

function normalizeSeriesNameForGrouping(value: string): string {
  const stripped = value
    .trim()
    .toLocaleLowerCase('ru-RU')
    .replaceAll('ё', 'е')
    .replace(/\s*\[[^\]]*\]/g, ' ')
    .replace(/\s*\([^)]*\)/g, ' ');
  const tokens = stripped.match(/\p{L}[\p{L}\p{N}]*|\p{N}+/gu) ?? [];
  return tokens.join(' ');
}

function seriesNameTokens(normalizedKey: string): string[] {
  return normalizedKey.split(' ').filter(Boolean);
}

function canMergeSeriesKeys(shortKey: string, longKey: string): boolean {
  if (!shortKey || shortKey === longKey || shortKey.length >= longKey.length) {
    return false;
  }

  const shortTokens = seriesNameTokens(shortKey);
  const longTokens = seriesNameTokens(longKey);
  if (shortTokens.length === 0 || longTokens.length === 0) {
    return false;
  }

  const covered = shortTokens.every((shortToken) =>
    longTokens.some(
      (longToken) => longToken.startsWith(shortToken) || shortToken.startsWith(longToken),
    ),
  );
  if (!covered) {
    return false;
  }

  return shortTokens.length >= 2 || shortTokens.some((token) => token.length >= 5);
}

function pickSeriesDisplayTitle(names: string[]): string {
  const withoutAnnotation = names.filter((name) => !/[[\]]/.test(name));
  const pool = withoutAnnotation.length > 0 ? withoutAnnotation : names;
  const counts = new Map<string, number>();

  for (const name of pool) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return [...counts.entries()].sort((left, right) => {
    if (right[1] !== left[1]) {
      return right[1] - left[1];
    }

    const tokenDelta =
      seriesNameTokens(normalizeSeriesNameForGrouping(right[0])).length -
      seriesNameTokens(normalizeSeriesNameForGrouping(left[0])).length;
    if (tokenDelta !== 0) {
      return tokenDelta;
    }

    return left[0].localeCompare(right[0], 'ru');
  })[0][0];
}

function mergeSeriesBuckets(
  buckets: Map<string, { names: string[]; items: ContentItemCardDto[] }>,
): Map<string, { names: string[]; items: ContentItemCardDto[] }> {
  const parent = new Map<string, string>();
  for (const key of buckets.keys()) {
    parent.set(key, key);
  }

  const find = (key: string): string => {
    const current = parent.get(key) ?? key;
    if (current !== key) {
      const root = find(current);
      parent.set(key, root);
      return root;
    }

    return key;
  };

  const keysByLength = [...buckets.keys()].sort((left, right) => left.length - right.length);
  for (const shortKey of keysByLength) {
    const hosts = [...buckets.keys()]
      .filter((longKey) => canMergeSeriesKeys(shortKey, longKey))
      .sort(
        (left, right) =>
          (buckets.get(right)?.items.length ?? 0) - (buckets.get(left)?.items.length ?? 0),
      );
    if (hosts.length === 0) {
      continue;
    }

    parent.set(find(shortKey), find(hosts[0]));
  }

  const merged = new Map<string, { names: string[]; items: ContentItemCardDto[] }>();
  for (const [key, bucket] of buckets) {
    const root = find(key);
    const target = merged.get(root) ?? { names: [], items: [] };
    target.names.push(...bucket.names);
    target.items.push(...bucket.items);
    merged.set(root, target);
  }

  return merged;
}

function buildEditionGroups(items: ContentItemCardDto[]): CatalogEditionGroup[] {
  const sortedItems = sortItems(items);
  const repeatedIdentifierKeys = new Set<string>();
  const identifierCounts = new Map<string, number>();

  for (const item of sortedItems) {
    for (const identifierKey of getNormalizedIdentifierKeys(item)) {
      identifierCounts.set(identifierKey, (identifierCounts.get(identifierKey) ?? 0) + 1);
    }
  }

  for (const [key, count] of identifierCounts.entries()) {
    if (count > 1) {
      repeatedIdentifierKeys.add(key);
    }
  }

  const groupedItems = new Map<string, ContentItemCardDto[]>();
  const firstIndexes = new Map<string, number>();

  sortedItems.forEach((item, index) => {
    const repeatedIdentifierKey =
      getNormalizedIdentifierKeys(item).find((key) => repeatedIdentifierKeys.has(key)) ?? null;
    const translatorsKey =
      getContributorsByRole(item, 'translator')
        .map((value) => value.trim().toLowerCase())
        .sort()
        .join('|') || 'no-translator';
    const editionKey = repeatedIdentifierKey
      ? `identifier:${repeatedIdentifierKey}`
      : [
          item.language?.trim().toLowerCase() || 'unknown-language',
          item.publication_year?.toString() || 'unknown-year',
          translatorsKey,
        ].join('::');

    const existing = groupedItems.get(editionKey) ?? [];
    existing.push(item);
    groupedItems.set(editionKey, existing);

    if (!firstIndexes.has(editionKey)) {
      firstIndexes.set(editionKey, index);
    }
  });

  return Array.from(groupedItems.entries())
    .map(([key, groupItems]) => {
      const representativeItem = groupItems[0];
      return {
        key,
        title: buildEditionLabel(representativeItem),
        representativeItem,
        items: groupItems,
        firstIndex: firstIndexes.get(key) ?? Number.POSITIVE_INFINITY,
      };
    })
    .sort((left, right) => left.firstIndex - right.firstIndex)
    .map(({ firstIndex: _firstIndex, ...edition }) => edition);
}

function buildWorkGroups(items: ContentItemCardDto[]): CatalogWorkGroup[] {
  const sortedItems = sortItems(items);
  const repeatedOriginalTitleKeys = new Set<string>();
  const repeatedIdentifierKeys = new Set<string>();
  const repeatedTitleKeys = new Set<string>();

  const originalTitleCounts = new Map<string, number>();
  const identifierCounts = new Map<string, number>();
  const titleCounts = new Map<string, number>();

  for (const item of sortedItems) {
    const originalTitleKey = normalizeTitleForGrouping(item.original_title ?? null);
    if (originalTitleKey) {
      originalTitleCounts.set(
        originalTitleKey,
        (originalTitleCounts.get(originalTitleKey) ?? 0) + 1,
      );
    }

    for (const identifierKey of getNormalizedIdentifierKeys(item)) {
      identifierCounts.set(identifierKey, (identifierCounts.get(identifierKey) ?? 0) + 1);
    }

    const titleKey = normalizeTitleForGrouping(item.title);
    if (titleKey) {
      titleCounts.set(titleKey, (titleCounts.get(titleKey) ?? 0) + 1);
    }
  }

  for (const [key, count] of originalTitleCounts.entries()) {
    if (count > 1) {
      repeatedOriginalTitleKeys.add(key);
    }
  }

  for (const [key, count] of identifierCounts.entries()) {
    if (count > 1) {
      repeatedIdentifierKeys.add(key);
    }
  }

  for (const [key, count] of titleCounts.entries()) {
    if (count > 1) {
      repeatedTitleKeys.add(key);
    }
  }

  const groupedItems = new Map<string, ContentItemCardDto[]>();
  const firstIndexes = new Map<string, number>();

  sortedItems.forEach((item, index) => {
    const originalTitleKey = normalizeTitleForGrouping(item.original_title ?? null);
    const identifierKey =
      getNormalizedIdentifierKeys(item).find((key) => repeatedIdentifierKeys.has(key)) ?? null;
    const titleKey = normalizeTitleForGrouping(item.title);
    const workGroupKey =
      originalTitleKey && repeatedOriginalTitleKeys.has(originalTitleKey)
        ? `original:${originalTitleKey}`
        : identifierKey
          ? `identifier:${identifierKey}`
          : titleKey && repeatedTitleKeys.has(titleKey)
            ? `title:${titleKey}`
            : `item:${item.id}`;

    const existing = groupedItems.get(workGroupKey) ?? [];
    existing.push(item);
    groupedItems.set(workGroupKey, existing);

    if (!firstIndexes.has(workGroupKey)) {
      firstIndexes.set(workGroupKey, index);
    }
  });

  return Array.from(groupedItems.entries())
    .map(([key, groupItems]) => {
      const titleFrequency = new Map<string, number>();

      for (const item of groupItems) {
        const currentCount = titleFrequency.get(item.title) ?? 0;
        titleFrequency.set(item.title, currentCount + 1);
      }

      const canonicalTitle =
        [...titleFrequency.entries()].sort((left, right) => {
          if (right[1] !== left[1]) {
            return right[1] - left[1];
          }

          const leftIndex = groupItems.findIndex((item) => item.title === left[0]);
          const rightIndex = groupItems.findIndex((item) => item.title === right[0]);
          return leftIndex - rightIndex;
        })[0]?.[0] ??
        groupItems[0]?.title ??
        'Без названия';

      const representativeItem =
        groupItems.find((item) => item.title === canonicalTitle) ?? groupItems[0];

      return {
        key,
        canonicalTitle,
        representativeItem,
        editions: buildEditionGroups(groupItems),
        items: groupItems,
        firstIndex: firstIndexes.get(key) ?? Number.POSITIVE_INFINITY,
      };
    })
    .sort((left, right) => left.firstIndex - right.firstIndex)
    .map(({ firstIndex: _firstIndex, ...workGroup }) => workGroup);
}

function buildSeriesGroups(items: ContentItemCardDto[]): CatalogSeriesGroup[] {
  const seriesBuckets = new Map<string, { names: string[]; items: ContentItemCardDto[] }>();
  const standaloneItems: ContentItemCardDto[] = [];

  for (const item of items) {
    const seriesName = item.series_name?.trim();
    if (!seriesName) {
      standaloneItems.push(item);
      continue;
    }

    const key = normalizeSeriesNameForGrouping(seriesName) || seriesName.toLocaleLowerCase('ru-RU');
    const bucket = seriesBuckets.get(key) ?? { names: [], items: [] };
    bucket.names.push(seriesName);
    bucket.items.push(item);
    seriesBuckets.set(key, bucket);
  }

  const seriesGroups = Array.from(mergeSeriesBuckets(seriesBuckets).entries())
    .map(([key, bucket]) => ({
      key: `series:${key}`,
      title: pickSeriesDisplayTitle(bucket.names),
      workGroups: buildWorkGroups(bucket.items),
      itemsCount: bucket.items.length,
      isSeries: true,
      hasNumberedItems: bucket.items.some((item) => typeof item.series_position === 'number'),
    }))
    .sort(sortSeriesGroups);

  if (standaloneItems.length > 0) {
    seriesGroups.push({
      key: 'standalone',
      title: 'Вне серий',
      workGroups: buildWorkGroups(standaloneItems),
      itemsCount: standaloneItems.length,
      isSeries: false,
      hasNumberedItems: false,
    });
  }

  return seriesGroups;
}

export function buildLanguageGroups(items: ContentItemCardDto[]): CatalogLanguageGroup[] {
  const languageMap = new Map<string, ContentItemCardDto[]>();

  for (const item of items) {
    const languageKey = item.language?.trim().toLowerCase() || 'unknown';
    const existing = languageMap.get(languageKey) ?? [];
    existing.push(item);
    languageMap.set(languageKey, existing);
  }

  return Array.from(languageMap.entries())
    .map(([languageKey, languageItems]) => ({
      key: `language:${languageKey}`,
      title: getLanguageGroupTitle(languageItems[0]?.language ?? null),
      itemsCount: languageItems.length,
      seriesGroups: buildSeriesGroups(languageItems),
    }))
    .sort((left, right) => {
      if (left.title === 'Язык не указан') {
        return 1;
      }

      if (right.title === 'Язык не указан') {
        return -1;
      }

      return left.title.localeCompare(right.title, 'ru');
    });
}

export function buildItemFacts(item: ContentItemCardDto, showAuthors: boolean): string[] {
  const facts = [
    showAuthors ? getPrimaryAuthors(item).join(', ') || 'Автор не указан' : null,
    getGenreLabel(item),
    item.publication_year ? String(item.publication_year) : null,
    getMediaFormatLabel(item),
    formatFileSize(item.file_size_bytes),
    getTranslatorLine(item),
  ];

  return facts.filter((fact): fact is string => Boolean(fact));
}

export function buildWorkGroupFacts(workGroup: CatalogWorkGroup, showAuthors: boolean): string[] {
  const representativeItem = workGroup.representativeItem;
  const facts = [
    showAuthors ? getPrimaryAuthors(representativeItem).join(', ') || 'Автор не указан' : null,
    getGenreLabel(representativeItem),
    formatWorkYearSummary(workGroup.items),
    formatTranslatorSummary(workGroup.items),
    workGroup.editions.length > 1 ? formatEditionCount(workGroup.editions.length) : null,
    formatVariantCount(workGroup.items.length),
  ];

  return facts.filter((fact): fact is string => Boolean(fact));
}
