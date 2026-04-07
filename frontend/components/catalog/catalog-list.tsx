'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import type { CatalogSearchParams } from '@/lib/formatters/catalog-query';
import { cn } from '@/lib/utils';

type CatalogListProps = {
  items: ContentItemCardDto[];
  currentParams: CatalogSearchParams;
};

type CatalogSeriesGroup = {
  key: string;
  title: string;
  items: ContentItemCardDto[];
  isSeries: boolean;
  hasNumberedItems: boolean;
};

type CatalogLanguageGroup = {
  key: string;
  title: string;
  itemsCount: number;
  seriesGroups: CatalogSeriesGroup[];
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

function formatSeriesPosition(position: number | null | undefined): string | null {
  if (typeof position !== 'number' || !Number.isFinite(position)) {
    return null;
  }

  return Number.isInteger(position) ? String(position) : position.toFixed(1).replace(/\.0$/, '');
}

function sortItems(items: ContentItemCardDto[]): ContentItemCardDto[] {
  return [...items].sort((left, right) => {
    const leftPosition = typeof left.series_position === 'number' ? left.series_position : Number.POSITIVE_INFINITY;
    const rightPosition = typeof right.series_position === 'number' ? right.series_position : Number.POSITIVE_INFINITY;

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

function sortSeriesGroups(left: CatalogSeriesGroup, right: CatalogSeriesGroup): number {
  if (left.isSeries !== right.isSeries) {
    return left.isSeries ? -1 : 1;
  }

  const leftFirstPosition = left.items[0]?.series_position ?? Number.POSITIVE_INFINITY;
  const rightFirstPosition = right.items[0]?.series_position ?? Number.POSITIVE_INFINITY;

  if (leftFirstPosition !== rightFirstPosition) {
    return leftFirstPosition - rightFirstPosition;
  }

  return left.title.localeCompare(right.title, 'ru');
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
      items: sortItems(groupItems),
      isSeries: true,
      hasNumberedItems: groupItems.some((item) => typeof item.series_position === 'number'),
    }))
    .sort(sortSeriesGroups);

  if (standaloneItems.length > 0) {
    seriesGroups.push({
      key: 'standalone',
      title: 'Вне серий',
      items: sortItems(standaloneItems),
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
    formatFileSize(item.file_size_bytes),
    getTranslatorLine(item),
  ];

  return facts.filter((fact): fact is string => Boolean(fact));
}

export function CatalogList({ items, currentParams }: Readonly<CatalogListProps>) {
  const isComfortableView = currentParams.viewMode === 'comfortable';
  const showAuthors = currentParams.author.trim().length === 0;
  const languageGroups = useMemo(() => buildLanguageGroups(items), [items]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  function toggleItemSelection(itemId: string, checked: boolean) {
    setSelectedIds((currentIds) => {
      if (checked) {
        return currentIds.includes(itemId) ? currentIds : [...currentIds, itemId];
      }

      return currentIds.filter((currentId) => currentId !== itemId);
    });
  }

  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <div className="catalog-selection-toolbar" role="toolbar" aria-label="Выбор книг для групповых операций">
        <span className="catalog-selection-toolbar-summary" aria-live="polite">
          {selectedIds.length > 0 ? `Выбрано ${selectedIds.length}` : 'Отмечайте книги для групповых операций'}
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
              <span className="catalog-group-count">{formatItemCount(languageGroup.itemsCount)}</span>
            </header>

            <div className="catalog-series-group-list">
              {languageGroup.seriesGroups.map((seriesGroup) => (
                <section key={seriesGroup.key} className="catalog-series-group">
                  <header className="catalog-series-header">
                    <div className="stack compact-gap">
                      <div className="catalog-row-topline">
                        <span className="kicker">{seriesGroup.isSeries ? 'серия' : 'вне серий'}</span>
                        {seriesGroup.hasNumberedItems ? <span className="catalog-inline-pill">по порядку</span> : null}
                      </div>
                      <h4 className="catalog-group-title">{seriesGroup.title}</h4>
                    </div>
                    <span className="catalog-group-count">{seriesGroup.items.length}</span>
                  </header>

                  <div className="catalog-book-list">
                    {seriesGroup.items.map((item) => {
                      const itemFacts = buildItemFacts(item, showAuthors);
                      const sequenceLabel = seriesGroup.isSeries ? formatSeriesPosition(item.series_position) : null;
                      const isSelected = selectedIds.includes(item.id);

                      return (
                        <article
                          key={item.id}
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
                              aria-label={`Выбрать ${item.title}`}
                              checked={isSelected}
                              onChange={(event) => {
                                toggleItemSelection(item.id, event.currentTarget.checked);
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
                              <Link prefetch={false} href={`/items/${item.id}`} className="catalog-book-link">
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
