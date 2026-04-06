'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { buttonVariants } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { buildCatalogExplainMatch } from '@/lib/formatters/catalog-explain';
import {
  buildCatalogHref,
  shouldUseAuthorBibliographyMode,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';
import { getCatalogCardReadiness } from '@/lib/formatters/catalog-readiness';
import { cn } from '@/lib/utils';

type CatalogListProps = {
  items: ContentItemCardDto[];
  currentParams: CatalogSearchParams;
  selectedItemId: string | null;
};

type CatalogBibliographyGroup = {
  key: string;
  title: string;
  description: string;
  items: ContentItemCardDto[];
  isSeries: boolean;
  hasNumberedItems: boolean;
};

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentItemCardDto['content_type'], string>;

const AUTHOR_BIBLIOGRAPHY_STORAGE_KEY_PREFIX = 'khome.catalog.author-bibliography';

function formatFileSizeKilobytes(fileSizeBytes: number | null | undefined): string | null {
  if (typeof fileSizeBytes !== 'number' || !Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return null;
  }

  return `${Math.max(1, Math.round(fileSizeBytes / 1024))} КБ`;
}

function buildBibliography(item: ContentItemCardDto): string[] {
  const details = [
    item.language ? item.language.toUpperCase() : null,
    item.publication_year ? String(item.publication_year) : null,
    item.primary_file?.media_format ?? null,
    item.original_title ? `ориг. ${item.original_title}` : null,
    typeof item.page_count === 'number' && Number.isFinite(item.page_count) ? `${item.page_count} стр.` : null,
    formatFileSizeKilobytes(item.file_size_bytes),
  ];

  return details.filter((value): value is string => Boolean(value));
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

function buildSeriesLabel(item: ContentItemCardDto): string | null {
  if (!item.series_name) {
    return null;
  }

  if (typeof item.series_position === 'number' && Number.isFinite(item.series_position)) {
    return `#${item.series_position} · ${item.series_name}`;
  }

  return item.series_name;
}

function formatSeriesPosition(position: number | null | undefined): string | null {
  if (typeof position !== 'number' || !Number.isFinite(position)) {
    return null;
  }

  return Number.isInteger(position) ? String(position) : position.toFixed(1).replace(/\.0$/, '');
}

function sortBibliographyItems(items: ContentItemCardDto[]): ContentItemCardDto[] {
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

function buildAuthorBibliographyGroups(items: ContentItemCardDto[]): CatalogBibliographyGroup[] {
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
    .map(([seriesName, groupItems]) => {
      const sortedItems = sortBibliographyItems(groupItems);
      const group: CatalogBibliographyGroup = {
        key: `series:${seriesName}`,
        title: seriesName,
        description:
          sortedItems.some((item) => typeof item.series_position === 'number')
            ? 'Книги внутри цикла показаны в порядке серии, чтобы проще выбрать, с чего читать.'
            : 'Книги цикла собраны вместе, чтобы сравнивать их как единую библиографию автора.',
        items: sortedItems,
        isSeries: true,
        hasNumberedItems: sortedItems.some((item) => typeof item.series_position === 'number'),
      };

      return group;
    })
    .sort((left, right) => {
      const leftFirst = left.items[0]?.series_position ?? Number.POSITIVE_INFINITY;
      const rightFirst = right.items[0]?.series_position ?? Number.POSITIVE_INFINITY;

      if (leftFirst !== rightFirst) {
        return leftFirst - rightFirst;
      }

      return left.title.localeCompare(right.title, 'ru');
    });

  if (standaloneItems.length > 0) {
    seriesGroups.push({
      key: 'standalone',
      title: 'Вне серий',
      description: 'Отдельные книги и документы автора без привязки к циклу.',
      items: sortBibliographyItems(standaloneItems),
      isSeries: false,
      hasNumberedItems: false,
    });
  }

  return seriesGroups;
}

function shouldOpenBibliographyGroup(
  group: CatalogBibliographyGroup,
  index: number,
  selectedItemId: string | null,
): boolean {
  if (!group.isSeries) {
    return true;
  }

  if (selectedItemId && group.items.some((item) => item.id === selectedItemId)) {
    return true;
  }

  return index === 0;
}

function getAuthorBibliographyStorageKey(author: string): string {
  return `${AUTHOR_BIBLIOGRAPHY_STORAGE_KEY_PREFIX}:${author.trim().toLowerCase()}`;
}

function getInitialExpandedSeriesKeys(
  groups: CatalogBibliographyGroup[],
  selectedItemId: string | null,
): string[] {
  return groups
    .filter((group, index) => group.isSeries && shouldOpenBibliographyGroup(group, index, selectedItemId))
    .map((group) => group.key);
}

function normalizeExpandedSeriesKeys(
  keys: string[],
  groups: CatalogBibliographyGroup[],
): string[] {
  const validKeys = new Set(groups.filter((group) => group.isSeries).map((group) => group.key));
  return keys.filter((key) => validKeys.has(key));
}

function readStoredExpandedSeriesKeys(storageKey: string): string[] | null {
  try {
    const rawValue = globalThis.localStorage.getItem(storageKey);
    if (!rawValue) {
      return null;
    }

    const parsed = JSON.parse(rawValue);
    if (!Array.isArray(parsed)) {
      return null;
    }

    return parsed.filter((value): value is string => typeof value === 'string');
  } catch {
    return null;
  }
}

function writeStoredExpandedSeriesKeys(storageKey: string, keys: string[]): void {
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(keys));
  } catch {
    // ignore storage failures for non-critical UI state
  }
}

function formatExpandedSeriesSummary(expandedCount: number, totalCount: number): string {
  return `Раскрыто ${expandedCount} из ${totalCount} серий`;
}

export function CatalogList({ items, currentParams, selectedItemId }: Readonly<CatalogListProps>) {
  const isComfortableView = currentParams.viewMode === 'comfortable';
  const isTableView = currentParams.viewMode === 'table';
  const isPreviewSplit = currentParams.previewMode === 'split';
  const isAuthorBibliographyMode = shouldUseAuthorBibliographyMode(currentParams);
  const bibliographyGroups = useMemo(() => buildAuthorBibliographyGroups(items), [items]);
  const seriesGroups = useMemo(
    () => bibliographyGroups.filter((group) => group.isSeries),
    [bibliographyGroups],
  );
  const bibliographyStorageKey = useMemo(
    () => getAuthorBibliographyStorageKey(currentParams.author),
    [currentParams.author],
  );
  const initialExpandedSeriesKeys = useMemo(
    () => getInitialExpandedSeriesKeys(bibliographyGroups, selectedItemId),
    [bibliographyGroups, selectedItemId],
  );
  const [expandedSeriesKeys, setExpandedSeriesKeys] = useState<string[]>(initialExpandedSeriesKeys);
  const expandedSeriesCount = seriesGroups.filter((group) => expandedSeriesKeys.includes(group.key)).length;
  const areAllSeriesExpanded =
    seriesGroups.length > 0 && seriesGroups.every((group) => expandedSeriesKeys.includes(group.key));

  useEffect(() => {
    if (!isAuthorBibliographyMode) {
      return;
    }

    const storedKeys = readStoredExpandedSeriesKeys(bibliographyStorageKey);
    if (storedKeys === null) {
      setExpandedSeriesKeys(initialExpandedSeriesKeys);
      return;
    }

    setExpandedSeriesKeys(normalizeExpandedSeriesKeys(storedKeys, bibliographyGroups));
  }, [bibliographyGroups, bibliographyStorageKey, initialExpandedSeriesKeys, isAuthorBibliographyMode]);

  function handleSeriesDisclosureToggle(groupKey: string, isOpen: boolean) {
    setExpandedSeriesKeys((currentKeys) => {
      const nextKeys = isOpen
        ? Array.from(new Set([...currentKeys, groupKey]))
        : currentKeys.filter((key) => key !== groupKey);
      const normalizedKeys = normalizeExpandedSeriesKeys(nextKeys, bibliographyGroups);

      writeStoredExpandedSeriesKeys(bibliographyStorageKey, normalizedKeys);
      return normalizedKeys;
    });
  }

  function handleSetAllSeriesExpanded(isExpanded: boolean) {
    const nextKeys = isExpanded ? seriesGroups.map((group) => group.key) : [];
    const normalizedKeys = normalizeExpandedSeriesKeys(nextKeys, bibliographyGroups);

    writeStoredExpandedSeriesKeys(bibliographyStorageKey, normalizedKeys);
    setExpandedSeriesKeys(normalizedKeys);
  }

  if (isTableView) {
    return (
      <section className="catalog-list" aria-label="Список материалов каталога">
        <Table className="catalog-table">
          <TableHeader>
            <TableRow>
              <TableHead className="catalog-table-main-cell">Название</TableHead>
              <TableHead>Авторы</TableHead>
              <TableHead>Издание</TableHead>
              <TableHead>Серия</TableHead>
              <TableHead>Совпадение</TableHead>
              <TableHead>Статус</TableHead>
              <TableHead className="catalog-table-action-head">Действия</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const bibliography = buildBibliography(item);
              const isActive = isPreviewSplit && item.id === selectedItemId;
              const readiness = getCatalogCardReadiness(item);
              const primaryAuthors = getPrimaryAuthors(item);
              const seriesLabel = buildSeriesLabel(item);
              const explainMatch = buildCatalogExplainMatch(item, currentParams.q);
              const previewHref = buildCatalogHref(currentParams, {
                previewMode: 'split',
                selected: item.id,
              });

              return (
                <TableRow
                  key={item.id}
                  className={cn('catalog-table-row', isActive && 'catalog-table-row-active')}
                >
                  <TableCell className="catalog-table-main-cell">
                    <div className="catalog-table-main-copy">
                      <div className="catalog-row-topline">
                        <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
                      </div>
                      <h3 className="catalog-row-title">
                        <Link
                          prefetch={false}
                          href={previewHref}
                          className={cn('catalog-row-select-link', isActive && 'catalog-row-select-link-active')}
                        >
                          {item.title}
                        </Link>
                      </h3>
                      <p className="catalog-row-summary catalog-table-summary">
                        {item.summary ?? 'Краткое описание ещё не подготовлено.'}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="catalog-table-cell-stack">
                      <strong>{primaryAuthors.length > 0 ? primaryAuthors.join(', ') : 'Автор не указан'}</strong>
                      <span className="muted">качество: {item.metadata_quality}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="catalog-table-cell-stack">
                      <strong>{bibliography.length > 0 ? bibliography.join(' · ') : 'Метаданные уточняются'}</strong>
                      <span className="muted">{item.has_cover ? 'есть обложка' : 'без обложки'}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span>{seriesLabel ?? '—'}</span>
                  </TableCell>
                  <TableCell>
                    <span className="muted">{explainMatch ?? 'совпадение: по библиотечным полям'}</span>
                  </TableCell>
                  <TableCell>
                    <div className="catalog-table-cell-stack">
                      {readiness ? (
                        <div className="inline-with-info">
                          <span className={`status-pill${readiness.tone === 'warn' ? ' warn' : ''}`}>
                            {readiness.label}
                          </span>
                          <InfoTip content={readiness.description} label={`Подробнее о статусе: ${readiness.label}`} />
                        </div>
                      ) : <span className="muted">—</span>}
                    </div>
                  </TableCell>
                  <TableCell className="catalog-table-action-cell">
                    <div className="catalog-table-actions">
                      <Link
                        prefetch={false}
                        href={previewHref}
                        className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                      >
                        Открыть
                      </Link>
                      <Link
                        prefetch={false}
                        href={`/items/${item.id}`}
                        className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                      >
                        Карточка
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>
    );
  }

  if (isAuthorBibliographyMode) {
    return (
      <section className="catalog-list" aria-label="Авторская библиография каталога">
        {seriesGroups.length > 0 ? (
          <div className="catalog-bibliography-controls" role="toolbar" aria-label="Управление сериями автора">
            <div className="stack compact-gap">
              <div className="inline-with-info">
                <p className="catalog-bibliography-controls-summary" aria-live="polite">
                  {formatExpandedSeriesSummary(expandedSeriesCount, seriesGroups.length)}
                </p>
                <InfoTip
                  content="Для длинной библиографии можно раскрыть все серии сразу или быстро свернуть их обратно."
                  label="Подробнее об управлении сериями"
                />
              </div>
            </div>
            <div className="catalog-bibliography-controls-actions">
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-bibliography-control-button')}
                onClick={() => {
                  handleSetAllSeriesExpanded(true);
                }}
                disabled={areAllSeriesExpanded}
              >
                Раскрыть все серии
              </button>
              <button
                type="button"
                className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-bibliography-control-button')}
                onClick={() => {
                  handleSetAllSeriesExpanded(false);
                }}
                disabled={expandedSeriesKeys.length === 0}
              >
                Свернуть все серии
              </button>
            </div>
          </div>
        ) : null}
        <div className="catalog-group-list catalog-bibliography-list">
          {bibliographyGroups.map((group, index) => {
            const groupContent = (
              <>
                <header className="catalog-group-header catalog-bibliography-group-header">
                  <div className="stack compact-gap">
                    <div className="catalog-row-topline">
                      <span className="kicker">{group.isSeries ? 'серия' : 'вне серий'}</span>
                      {group.hasNumberedItems ? <span className="catalog-inline-pill">по порядку</span> : null}
                    </div>
                    <div className="inline-with-info">
                      <h3 className="catalog-group-title">{group.title}</h3>
                      <InfoTip content={group.description} label={`Подробнее о группе ${group.title}`} />
                    </div>
                  </div>
                  <span className="catalog-group-count">{group.items.length} в выдаче</span>
                </header>

                <div className="catalog-bibliography-rows">
                  {group.items.map((item) => {
                    const bibliography = buildBibliography(item);
                    const isActive = isPreviewSplit && item.id === selectedItemId;
                    const readiness = getCatalogCardReadiness(item);
                    const primaryAuthors = getPrimaryAuthors(item);
                    const translatorLine = getTranslatorLine(item);
                    const explainMatch = buildCatalogExplainMatch(item, currentParams.q);
                    const previewHref = buildCatalogHref(currentParams, {
                      previewMode: 'split',
                      selected: item.id,
                    });
                    const sequenceLabel = group.isSeries ? formatSeriesPosition(item.series_position) : null;
                    const bibliographicTail = [translatorLine, ...bibliography].filter(
                      (value): value is string => Boolean(value),
                    );

                    return (
                      <article
                        key={item.id}
                        className={cn(
                          'catalog-bibliography-row',
                          isComfortableView && 'catalog-bibliography-row-comfortable',
                          isActive && 'catalog-bibliography-row-active',
                        )}
                      >
                        <div className="catalog-bibliography-sequence" aria-hidden="true">
                          <span>{sequenceLabel ?? '•'}</span>
                        </div>

                        <div className="catalog-bibliography-main">
                          <div className="catalog-row-topline">
                            <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
                            {item.primary_file?.media_format ? (
                              <span className="catalog-inline-pill">{item.primary_file.media_format.toUpperCase()}</span>
                            ) : null}
                          </div>

                          <div className="stack compact-gap">
                            <h3 className="catalog-row-title catalog-bibliography-title">
                              <Link
                                prefetch={false}
                                href={previewHref}
                                className={cn(
                                  'catalog-row-select-link',
                                  isActive && 'catalog-row-select-link-active',
                                )}
                              >
                                {item.title}
                              </Link>
                            </h3>

                            <p className="catalog-bibliography-authors">
                              {primaryAuthors.length > 0 ? primaryAuthors.join(', ') : 'Автор не указан'}
                            </p>

                            {bibliographicTail.length > 0 ? (
                              <p className="catalog-bibliography-meta">{bibliographicTail.join(' · ')}</p>
                            ) : null}

                            {explainMatch ? (
                              <p className="muted catalog-row-note catalog-row-match">{explainMatch}</p>
                            ) : null}

                            {isComfortableView ? (
                              <p className="catalog-row-summary catalog-bibliography-summary">
                                {item.summary ?? 'Краткое описание ещё не подготовлено.'}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="catalog-bibliography-side">
                          {readiness ? (
                            <div className="inline-with-info inline-with-info-end">
                              <span className={`status-pill${readiness.tone === 'warn' ? ' warn' : ''}`}>
                                {readiness.label}
                              </span>
                              <InfoTip content={readiness.description} label={`Подробнее о статусе: ${readiness.label}`} />
                            </div>
                          ) : null}
                          <div className="catalog-bibliography-actions">
                            <Link
                              prefetch={false}
                              href={previewHref}
                              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                            >
                              Открыть
                            </Link>
                            <Link
                              prefetch={false}
                              href={`/items/${item.id}/read`}
                              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                            >
                              Читать
                            </Link>
                            <Link
                              prefetch={false}
                              href={`/items/${item.id}`}
                              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                            >
                              Карточка
                            </Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            );

            if (!group.isSeries) {
              return (
                <section key={group.key} className="catalog-group catalog-bibliography-group">
                  {groupContent}
                </section>
              );
            }

            return (
              <details
                key={group.key}
                className="catalog-group catalog-bibliography-group catalog-bibliography-disclosure"
                open={expandedSeriesKeys.includes(group.key)}
                onToggle={(event) => {
                  handleSeriesDisclosureToggle(group.key, event.currentTarget.open);
                }}
              >
                <summary
                  className="catalog-bibliography-summary-toggle"
                  aria-label={`Переключить серию ${group.title}`}
                >
                  <div className="catalog-bibliography-summary-toggle-copy">
                    <span className="catalog-bibliography-summary-toggle-icon" aria-hidden="true">▾</span>
                    <span className="catalog-bibliography-summary-toggle-label">{group.title}</span>
                  </div>
                  <span className="catalog-bibliography-summary-toggle-meta">
                    {group.items.length} · {group.hasNumberedItems ? 'есть порядок серии' : 'без явного порядка'}
                  </span>
                </summary>
                {groupContent}
              </details>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <div className={cn('catalog-compact-list', isComfortableView && 'catalog-compact-list-comfortable')}>
        {items.map((item) => {
          const bibliography = buildBibliography(item);
          const isActive = isPreviewSplit && item.id === selectedItemId;
          const readiness = getCatalogCardReadiness(item);
          const primaryAuthors = getPrimaryAuthors(item);
          const seriesLabel = buildSeriesLabel(item);
          const genreLine = item.genres?.slice(0, 3).join(', ');
          const keywordLine = item.keywords?.slice(0, 3).join(', ');
          const explainMatch = buildCatalogExplainMatch(item, currentParams.q);
          const previewHref = buildCatalogHref(currentParams, {
            previewMode: 'split',
            selected: item.id,
          });

          return (
            <article
              key={item.id}
              className={cn(
                'catalog-compact-item',
                isComfortableView && 'catalog-compact-item-comfortable',
                isActive && 'catalog-compact-item-active',
              )}
            >
              <div className="catalog-compact-main">
                <div className="catalog-row-topline">
                  <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
                  {seriesLabel ? <span className="catalog-inline-pill">{seriesLabel}</span> : null}
                </div>
                <div className="stack compact-gap">
                  <h3 className="catalog-row-title">
                    <Link
                      prefetch={false}
                      href={previewHref}
                      className={cn('catalog-row-select-link', isActive && 'catalog-row-select-link-active')}
                    >
                      {item.title}
                    </Link>
                  </h3>
                  <p className="catalog-compact-authors">
                    {primaryAuthors.length > 0 ? primaryAuthors.join(', ') : 'Автор не указан'}
                  </p>
                  {explainMatch ? <p className="muted catalog-row-note catalog-row-match">{explainMatch}</p> : null}
                  <p className="catalog-row-summary">
                    {item.summary ?? 'Краткое описание ещё не подготовлено.'}
                  </p>
                  {genreLine ? <p className="muted catalog-row-note">Жанры: {genreLine}</p> : null}
                  {keywordLine ? <p className="muted catalog-row-note">Ключевые слова: {keywordLine}</p> : null}
                </div>
                <div className="catalog-compact-meta">
                  {bibliography.length > 0 ? (
                    <span>{bibliography.join(' · ')}</span>
                  ) : (
                    <span>Метаданные ещё уточняются</span>
                  )}
                  <span>качество: {item.metadata_quality}</span>
                  {item.has_cover ? <span>есть обложка</span> : <span>без обложки</span>}
                </div>
              </div>
              <div className="catalog-compact-side">
                {readiness ? (
                  <span className={`status-pill${readiness.tone === 'warn' ? ' warn' : ''}`}>
                    {readiness.label}
                  </span>
                ) : null}
                <Link
                  prefetch={false}
                  href={previewHref}
                  className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                >
                  Открыть
                </Link>
                <Link
                  prefetch={false}
                  href={`/items/${item.id}`}
                  className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                >
                  Карточка
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
