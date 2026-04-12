'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { buildCatalogReturnHref, buildContentItemHref } from '@/lib/formatters/catalog-navigation';
import type { CatalogSearchParams } from '@/lib/formatters/catalog-query';
import { cn } from '@/lib/utils';

type CatalogListProps = {
  items: ContentItemCardDto[];
  currentParams: CatalogSearchParams;
};

type CatalogSeriesGroup = {
  key: string;
  title: string;
  workGroups: CatalogWorkGroup[];
  itemsCount: number;
  isSeries: boolean;
  hasNumberedItems: boolean;
};

type CatalogLanguageGroup = {
  key: string;
  title: string;
  itemsCount: number;
  seriesGroups: CatalogSeriesGroup[];
};

type CatalogWorkGroup = {
  key: string;
  canonicalTitle: string;
  representativeItem: ContentItemCardDto;
  editions: CatalogEditionGroup[];
  items: ContentItemCardDto[];
};

type CatalogEditionGroup = {
  key: string;
  title: string;
  representativeItem: ContentItemCardDto;
  items: ContentItemCardDto[];
};

type CatalogEditionFact = {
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

function formatFileSize(fileSizeBytes: number | null | undefined): string | null {
  if (typeof fileSizeBytes !== 'number' || !Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return null;
  }

  if (fileSizeBytes >= 1024 * 1024) {
    return `${(fileSizeBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} МБ`;
  }

  return `${Math.max(1, Math.round(fileSizeBytes / 1024))} КБ`;
}

function humanizeLooseValue(value: string): string {
  const normalized = value.trim();
  if (!normalized) {
    return '';
  }

  const lowerCased = normalized.toLowerCase().replace(/[_-]+/g, ' ');
  return lowerCased.charAt(0).toUpperCase() + lowerCased.slice(1);
}

function getPrimaryAuthors(item: ContentItemCardDto): string[] {
  const contributors = item.contributors ?? [];
  const authors = contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : contributors;
  return visibleContributors.map((contributor) => contributor.display_name).filter(Boolean);
}

function getContributorsByRole(item: ContentItemCardDto, role: string): string[] {
  return (item.contributors ?? [])
    .filter((contributor) => contributor.role === role)
    .map((contributor) => contributor.display_name)
    .filter(Boolean);
}

function getTranslatorLine(item: ContentItemCardDto): string | null {
  const translators = getContributorsByRole(item, 'translator');
  if (translators.length === 0) {
    return null;
  }

  return `пер. ${translators.join(', ')}`;
}

function getMediaFormatLabel(item: ContentItemCardDto): string | null {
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

function formatSeriesPosition(position: number | null | undefined): string | null {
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

function getLanguageGroupTitle(language: string | null): string {
  if (!language?.trim()) {
    return 'Язык не указан';
  }

  return languageLabelMap[language.trim().toLowerCase()] ?? humanizeLooseValue(language);
}

function getGenreLabel(item: ContentItemCardDto): string | null {
  if (!item.genres || item.genres.length === 0) {
    return null;
  }

  return item.genres
    .slice(0, 2)
    .map((genre) => genreLabelMap[genre.trim().toLowerCase()] ?? humanizeLooseValue(genre))
    .join(', ');
}

function formatItemCount(count: number): string {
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

function formatVariantCount(count: number): string {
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

function formatEditionCount(count: number): string {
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

function buildVariantSelectionLabel(item: ContentItemCardDto): string {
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

function buildEditionFacts(editionGroup: CatalogEditionGroup): CatalogEditionFact[] {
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

function buildEditionInfoContent(editionGroup: CatalogEditionGroup): string {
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
  const seriesMap = new Map<string, ContentItemCardDto[]>();
  const standaloneItems: ContentItemCardDto[] = [];

  for (const item of items) {
    const seriesName = item.series_name?.trim();
    if (seriesName) {
      const existing = seriesMap.get(seriesName) ?? [];
      existing.push(item);
      seriesMap.set(seriesName, existing);
      continue;
    }

    standaloneItems.push(item);
  }

  const seriesGroups = Array.from(seriesMap.entries())
    .map(([seriesName, groupItems]) => ({
      key: `series:${seriesName}`,
      title: seriesName,
      workGroups: buildWorkGroups(groupItems),
      itemsCount: groupItems.length,
      isSeries: true,
      hasNumberedItems: groupItems.some((item) => typeof item.series_position === 'number'),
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

function buildLanguageGroups(items: ContentItemCardDto[]): CatalogLanguageGroup[] {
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

function buildItemFacts(item: ContentItemCardDto, showAuthors: boolean): string[] {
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

function buildWorkGroupFacts(workGroup: CatalogWorkGroup, showAuthors: boolean): string[] {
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

function CatalogItemRow({
  catalogReturnHref,
  item,
  showAuthors,
  isComfortableView,
  isSelected,
  onToggleSelection,
  sequenceLabel,
}: Readonly<{
  catalogReturnHref: string;
  item: ContentItemCardDto;
  showAuthors: boolean;
  isComfortableView: boolean;
  isSelected: boolean;
  onToggleSelection: (itemId: string, checked: boolean) => void;
  sequenceLabel?: string | null;
}>) {
  const itemFacts = buildItemFacts(item, showAuthors);

  return (
    <article
      className={cn(
        'catalog-book-row',
        isComfortableView ? 'catalog-book-row-detailed' : 'catalog-book-row-compact',
        isSelected && 'catalog-book-row-selected',
      )}
    >
      <div className="catalog-book-checkbox-cell">
        <input
          type="checkbox"
          className="catalog-book-checkbox"
          aria-label={buildVariantSelectionLabel(item)}
          checked={isSelected}
          onChange={(event) => {
            onToggleSelection(item.id, event.currentTarget.checked);
          }}
        />
      </div>

      {sequenceLabel ? (
        <div className="catalog-book-sequence" aria-label={`Номер в серии: ${sequenceLabel}`}>
          {sequenceLabel}
        </div>
      ) : null}

      <div className="catalog-book-main">
        <div className="catalog-book-inline">
          <Link
            prefetch={false}
            href={buildContentItemHref(item.id, catalogReturnHref)}
            className="catalog-book-link"
          >
            {item.title}
          </Link>
          {itemFacts.map((fact) => (
            <span key={`${item.id}-${fact}`} className="catalog-book-meta-chip">
              {fact}
            </span>
          ))}
        </div>

        {isComfortableView ? (
          <p className="catalog-book-summary">
            {item.summary ?? 'Краткое описание пока не добавлено.'}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function CatalogList({ items, currentParams }: Readonly<CatalogListProps>) {
  const isComfortableView = currentParams.viewMode === 'comfortable';
  const showAuthors = currentParams.author.trim().length === 0;
  const languageGroups = useMemo(() => buildLanguageGroups(items), [items]);
  const catalogReturnHref = useMemo(() => buildCatalogReturnHref(currentParams), [currentParams]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedWorkGroupKeys, setExpandedWorkGroupKeys] = useState<string[]>([]);

  function toggleItemSelection(itemId: string, checked: boolean) {
    setSelectedIds((currentIds) => {
      if (checked) {
        return currentIds.includes(itemId) ? currentIds : [...currentIds, itemId];
      }

      return currentIds.filter((currentId) => currentId !== itemId);
    });
  }

  function toggleWorkGroup(workGroupKey: string) {
    setExpandedWorkGroupKeys((currentKeys) =>
      currentKeys.includes(workGroupKey)
        ? currentKeys.filter((key) => key !== workGroupKey)
        : [...currentKeys, workGroupKey],
    );
  }

  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <div
        className="catalog-selection-toolbar"
        role="toolbar"
        aria-label="Выбор книг для групповых операций"
      >
        <span className="catalog-selection-toolbar-summary" aria-live="polite">
          {selectedIds.length > 0
            ? `Выбрано ${selectedIds.length}`
            : 'Отмечайте книги для групповых операций'}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={selectedIds.length === 0}
          onClick={() => {
            setSelectedIds([]);
          }}
        >
          Снять выбор
        </Button>
      </div>

      <div className="catalog-group-list catalog-language-group-list">
        {languageGroups.map((languageGroup) => (
          <section key={languageGroup.key} className="catalog-group catalog-language-group">
            <header className="catalog-group-header">
              <div className="stack compact-gap">
                <div className="catalog-row-topline">
                  <span className="kicker">язык</span>
                </div>
                <h3 className="catalog-group-title">{languageGroup.title}</h3>
              </div>
              <span className="catalog-group-count">
                {formatItemCount(languageGroup.itemsCount)}
              </span>
            </header>

            <div className="catalog-series-group-list">
              {languageGroup.seriesGroups.map((seriesGroup) => (
                <section key={seriesGroup.key} className="catalog-series-group">
                  <header className="catalog-series-header">
                    <div className="stack compact-gap">
                      <div className="catalog-row-topline">
                        <span className="kicker">
                          {seriesGroup.isSeries ? 'серия' : 'вне серий'}
                        </span>
                        {seriesGroup.hasNumberedItems ? (
                          <span className="catalog-inline-pill">по порядку</span>
                        ) : null}
                      </div>
                      <h4 className="catalog-group-title">{seriesGroup.title}</h4>
                    </div>
                    <span className="catalog-group-count">{seriesGroup.itemsCount}</span>
                  </header>

                  <div className="catalog-book-list">
                    {seriesGroup.workGroups.map((workGroup) => {
                      const representativeItem = workGroup.representativeItem;
                      const workGroupFacts = buildWorkGroupFacts(workGroup, showAuthors);
                      const sequenceLabel = seriesGroup.isSeries
                        ? formatSeriesPosition(representativeItem.series_position)
                        : null;
                      const isExpanded = expandedWorkGroupKeys.includes(workGroup.key);

                      if (workGroup.items.length === 1) {
                        return (
                          <CatalogItemRow
                            key={representativeItem.id}
                            catalogReturnHref={catalogReturnHref}
                            item={representativeItem}
                            showAuthors={showAuthors}
                            isComfortableView={isComfortableView}
                            isSelected={selectedIds.includes(representativeItem.id)}
                            onToggleSelection={toggleItemSelection}
                            sequenceLabel={sequenceLabel}
                          />
                        );
                      }

                      return (
                        <section key={workGroup.key} className="catalog-work-group">
                          <article
                            className={cn(
                              'catalog-book-row',
                              'catalog-book-row-grouped',
                              isComfortableView
                                ? 'catalog-book-row-detailed'
                                : 'catalog-book-row-compact',
                            )}
                          >
                            <div className="catalog-book-checkbox-cell">
                              <span className="catalog-book-group-marker" aria-hidden="true">
                                ≈
                              </span>
                            </div>

                            {sequenceLabel ? (
                              <div
                                className="catalog-book-sequence"
                                aria-label={`Номер в серии: ${sequenceLabel}`}
                              >
                                {sequenceLabel}
                              </div>
                            ) : null}

                            <div className="catalog-book-main">
                              <div className="catalog-book-inline">
                                <Link
                                  prefetch={false}
                                  href={buildContentItemHref(
                                    representativeItem.id,
                                    catalogReturnHref,
                                  )}
                                  className="catalog-book-link"
                                >
                                  {workGroup.canonicalTitle}
                                </Link>
                                {workGroupFacts.map((fact) => (
                                  <span
                                    key={`${workGroup.key}-${fact}`}
                                    className="catalog-book-meta-chip"
                                  >
                                    {fact}
                                  </span>
                                ))}
                                <button
                                  type="button"
                                  className="catalog-book-variant-toggle"
                                  aria-expanded={isExpanded}
                                  onClick={() => {
                                    toggleWorkGroup(workGroup.key);
                                  }}
                                >
                                  {isExpanded
                                    ? 'Скрыть издания'
                                    : `${formatEditionCount(workGroup.editions.length)} · ${formatVariantCount(workGroup.items.length)}`}
                                </button>
                              </div>

                              {isComfortableView ? (
                                <>
                                  <p className="catalog-book-summary">
                                    {representativeItem.summary ??
                                      'Краткое описание пока не добавлено.'}
                                  </p>
                                  <p className="catalog-book-variant-helper">
                                    Раскройте список, чтобы выбрать нужное издание, а затем
                                    конкретный файл или формат.
                                  </p>
                                </>
                              ) : null}
                            </div>
                          </article>

                          {isExpanded ? (
                            <div className="catalog-edition-group-list">
                              {workGroup.editions.map((editionGroup) => (
                                <section key={editionGroup.key} className="catalog-edition-group">
                                  <header className="catalog-edition-header">
                                    <div className="catalog-edition-heading inline-with-info">
                                      <h5 className="catalog-edition-title">
                                        {editionGroup.title}
                                      </h5>
                                      <InfoTip
                                        label={`Подробнее об издании ${editionGroup.title}`}
                                        content={buildEditionInfoContent(editionGroup)}
                                      />
                                    </div>

                                    <div className="catalog-edition-meta">
                                      {buildEditionFacts(editionGroup).map((fact) => (
                                        <span
                                          key={`${editionGroup.key}-${fact.key}`}
                                          className="catalog-inline-pill"
                                          title={fact.hint}
                                        >
                                          {fact.label}
                                        </span>
                                      ))}
                                      <span className="catalog-group-count">
                                        {formatVariantCount(editionGroup.items.length)}
                                      </span>
                                    </div>
                                  </header>

                                  <div className="catalog-book-variant-list">
                                    {editionGroup.items.map((variantItem) => (
                                      <CatalogItemRow
                                        key={variantItem.id}
                                        catalogReturnHref={catalogReturnHref}
                                        item={variantItem}
                                        showAuthors={showAuthors}
                                        isComfortableView={isComfortableView}
                                        isSelected={selectedIds.includes(variantItem.id)}
                                        onToggleSelection={toggleItemSelection}
                                      />
                                    ))}
                                  </div>
                                </section>
                              ))}
                            </div>
                          ) : null}
                        </section>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
