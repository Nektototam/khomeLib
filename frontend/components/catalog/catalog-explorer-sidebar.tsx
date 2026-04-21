'use client';

import Link from 'next/link';

import type { ContentItemsFacetsDto, FacetBucketDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useCatalogExplorerSidebarState } from '@/components/catalog/catalog-explorer-sidebar-state';
import { FormField, FormLabel } from '@/components/ui/form';
import { InfoTip } from '@/components/ui/info-tip';
import { Input } from '@/components/ui/input';
import {
  buildCatalogHref,
  getActiveCatalogFilters,
  getCatalogFilterResetChanges,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type CatalogExplorerSidebarProps = {
  currentParams: CatalogSearchParams;
  facets: ContentItemsFacetsDto;
  isLoading?: boolean;
};

type CatalogRefinementCardProps = {
  title: string;
  infoContent: string;
  infoLabel: string;
  hasAppliedMainSelection: boolean;
  entries: FacetBucketDto[];
  getHref: (entry: FacetBucketDto) => string;
  isActive: (entry: FacetBucketDto) => boolean;
  emptyMessage?: string;
};

function CatalogRefinementCard({
  title,
  infoContent,
  infoLabel,
  hasAppliedMainSelection,
  entries,
  getHref,
  isActive,
  emptyMessage = 'Нет данных',
}: Readonly<CatalogRefinementCardProps>) {
  return (
    <article className="explorer-summary-card">
      <div className="inline-with-info">
        <strong>{title}</strong>
        <InfoTip content={infoContent} label={infoLabel} />
      </div>
      {hasAppliedMainSelection ? (
        <ul>
          {entries.length > 0 ? (
            entries.map((entry) => {
              const active = isActive(entry);

              return (
                <li key={entry.value}>
                  <Link
                    prefetch={false}
                    href={getHref(entry)}
                    className={['explorer-facet-link', active ? 'explorer-facet-link-active' : '']
                      .join(' ')
                      .trim()}
                    aria-current={active ? 'true' : undefined}
                  >
                    {entry.label} · {entry.count}
                  </Link>
                </li>
              );
            })
          ) : (
            <li>{emptyMessage}</li>
          )}
        </ul>
      ) : (
        <p className="muted">Появится после основного выбора.</p>
      )}
    </article>
  );
}

export function CatalogExplorerSidebar({
  currentParams,
  facets,
  isLoading = false,
}: Readonly<CatalogExplorerSidebarProps>) {
  const {
    queryFilterValue,
    authorFilterValue,
    seriesFilterValue,
    setQueryFilterValue,
    setAuthorFilterValue,
    setSeriesFilterValue,
    handleMainSelectionSubmit,
    mainSelectionStatusLabel,
  } = useCatalogExplorerSidebarState({ currentParams });

  const activeFilters = getActiveCatalogFilters(currentParams);
  const hasAppliedMainSelection = Boolean(
    currentParams.q.trim() || currentParams.author.trim() || currentParams.series.trim(),
  );
  const authorSummary = facets.authors;
  const seriesSummary = facets.series;
  const genreSummary = facets.genres;
  const yearSummary = facets.years;
  const languageSummary = facets.languages;
  const formatSummary = facets.formats;
  const hasAnyConstraints = Boolean(currentParams.q) || activeFilters.length > 0;
  const clearHref = buildCatalogHref(currentParams, {
    q: '',
    offset: 0,
    author: '',
    series: '',
    genre: '',
    publicationYear: '',
    contentType: '',
    language: '',
    mediaFormat: '',
    hasText: '',
    metadataQuality: '',
    previewMode: 'off',
    selected: null,
  });

  return (
    <Card asChild className="explorer-sidebar stack p-6">
      <aside>
        <div className="stack compact-gap">
          <span className="kicker">каталог</span>
          <div className="inline-with-info">
            <h2 className="card-title explorer-section-title">Сузить выдачу</h2>
            <InfoTip
              content="Начните с названия, автора или серии. После этого можно дополнительно сузить уже найденное по жанру, году, языку и формату."
              label="Подробнее о фильтрах каталога"
            />
          </div>
        </div>

        {activeFilters.length > 0 ? (
          <div className="stack compact-gap">
            <span className="detail-fact-label">Активные фильтры</span>
            <div className="explorer-filter-pills" aria-label="Активные фильтры каталога">
              {activeFilters.map((filter) => (
                <Link
                  key={filter.key}
                  prefetch={false}
                  href={buildCatalogHref(currentParams, getCatalogFilterResetChanges(filter.key))}
                  className="explorer-filter-pill explorer-filter-pill-link"
                  aria-label={`Убрать фильтр ${filter.label}: ${filter.value}`}
                >
                  {filter.label}: {filter.value}
                  <span aria-hidden="true">×</span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        <div className="stack compact-gap">
          <div className="inline-with-info">
            <span className="detail-fact-label">Сначала выберите</span>
            <InfoTip
              content="Можно начать с названия, автора или серии — любой из этих параметров применяется автоматически после короткой паузы. Жанр, год, язык и формат работают ниже как уточнения по уже выбранной выдаче."
              label="Подробнее об основном выборе"
            />
          </div>
          <form
            action="/catalog"
            method="get"
            className="explorer-filter-form"
            onSubmit={handleMainSelectionSubmit}
          >
            <input type="hidden" name="limit" value={currentParams.limit} />
            {currentParams.viewMode === 'compact' ? null : (
              <input type="hidden" name="view" value={currentParams.viewMode} />
            )}

            <FormField>
              <FormLabel>Название</FormLabel>
              <Input
                type="search"
                name="q"
                value={queryFilterValue}
                onChange={(event) => setQueryFilterValue(event.target.value)}
                placeholder="Пикник на обочине, Picnic"
              />
            </FormField>

            <FormField>
              <FormLabel>Автор</FormLabel>
              <Input
                name="author"
                value={authorFilterValue}
                onChange={(event) => setAuthorFilterValue(event.target.value)}
                placeholder="Стругацкий, Le Guin"
              />
            </FormField>

            <FormField>
              <FormLabel>Серия</FormLabel>
              <Input
                name="series"
                value={seriesFilterValue}
                onChange={(event) => setSeriesFilterValue(event.target.value)}
                placeholder="Мир Полудня, Земноморье"
              />
            </FormField>

            {mainSelectionStatusLabel ? (
              <p className="explorer-filter-status" role="status" aria-live="polite">
                <span className="explorer-filter-status-dot" aria-hidden="true" />
                {mainSelectionStatusLabel}
              </p>
            ) : null}

            <div className="explorer-filter-actions">
              <Button type="submit">Применить</Button>
              <Button asChild variant="secondary">
                <Link prefetch={false} href={clearHref}>
                  Сбросить всё
                </Link>
              </Button>
            </div>
          </form>
        </div>

        <div className="stack compact-gap">
          <div className="inline-with-info">
            <span className="detail-fact-label">Потом уточните</span>
            <InfoTip
              content="Эти списки строятся по уже загруженной выдаче и помогают быстро сузить текущий набор результатов."
              label="Подробнее об уточнениях"
            />
          </div>
          {isLoading ? (
            <article className="explorer-summary-card">
              <strong>Списки появятся после загрузки</strong>
              <p className="card-summary">
                Как только появится выдача, здесь можно будет быстро уточнить её по авторам, сериям,
                жанрам, годам, языкам и форматам.
              </p>
            </article>
          ) : (
            <div className="explorer-summary-list">
              <CatalogRefinementCard
                title="Авторы"
                infoContent="Это уточнение по уже применённому основному выбору: показываем только тех авторов, которые доступны в текущей выборке по названию, автору или серии."
                infoLabel="Подробнее об уточнении по авторам"
                hasAppliedMainSelection={hasAppliedMainSelection}
                entries={authorSummary}
                getHref={(entry) =>
                  buildCatalogHref(currentParams, {
                    author: entry.label,
                    offset: 0,
                    selected: null,
                  })
                }
                isActive={(entry) => currentParams.author.trim().toLowerCase() === entry.value}
              />
              <CatalogRefinementCard
                title="Серии"
                infoContent="Это уточнение по уже применённому основному выбору: показываем только те циклы, которые доступны в текущей выборке по названию, автору или серии."
                infoLabel="Подробнее об уточнении по сериям"
                hasAppliedMainSelection={hasAppliedMainSelection}
                entries={seriesSummary}
                getHref={(entry) =>
                  buildCatalogHref(currentParams, {
                    series: entry.label,
                    offset: 0,
                    selected: null,
                  })
                }
                isActive={(entry) => currentParams.series.trim().toLowerCase() === entry.value}
              />
              <CatalogRefinementCard
                title="Жанры"
                infoContent="Жанры работают как уточнение по текущей выборке, а не как отдельный текстовый поиск."
                infoLabel="Подробнее об уточнении по жанрам"
                hasAppliedMainSelection={hasAppliedMainSelection}
                entries={genreSummary}
                getHref={(entry) =>
                  buildCatalogHref(currentParams, {
                    genre: entry.label,
                    offset: 0,
                    selected: null,
                  })
                }
                isActive={(entry) => currentParams.genre.trim().toLowerCase() === entry.value}
              />
              <CatalogRefinementCard
                title="Годы"
                infoContent="Годы показывают, какие издания доступны внутри уже выбранного набора результатов."
                infoLabel="Подробнее об уточнении по годам"
                hasAppliedMainSelection={hasAppliedMainSelection}
                entries={yearSummary}
                getHref={(entry) =>
                  buildCatalogHref(currentParams, {
                    publicationYear: entry.value,
                    offset: 0,
                    selected: null,
                  })
                }
                isActive={(entry) => currentParams.publicationYear.trim() === entry.value}
              />
              <CatalogRefinementCard
                title="Языки"
                infoContent="Языки уточняют текущую выборку и помогают быстро сузить смешанные результаты."
                infoLabel="Подробнее об уточнении по языкам"
                hasAppliedMainSelection={hasAppliedMainSelection}
                entries={languageSummary}
                getHref={(entry) =>
                  buildCatalogHref(currentParams, {
                    language: entry.value,
                    offset: 0,
                    selected: null,
                  })
                }
                isActive={(entry) => currentParams.language.trim().toLowerCase() === entry.value}
              />
              <CatalogRefinementCard
                title="Форматы"
                infoContent="Форматы тоже работают как уточнение по выборке: удобно отделять fb2, epub и pdf внутри текущих результатов."
                infoLabel="Подробнее об уточнении по форматам"
                hasAppliedMainSelection={hasAppliedMainSelection}
                entries={formatSummary}
                getHref={(entry) =>
                  buildCatalogHref(currentParams, {
                    mediaFormat: entry.value,
                    offset: 0,
                    selected: null,
                  })
                }
                isActive={(entry) =>
                  currentParams.mediaFormat.trim().toLowerCase() === entry.value
                }
              />

              <article className="explorer-summary-card">
                <strong>Действия</strong>
                <div className="explorer-sidebar-actions">
                  <Button asChild variant="secondary">
                    <Link prefetch={false} href={clearHref}>
                      {hasAnyConstraints ? 'Очистить фильтры' : 'Сбросить поиск'}
                    </Link>
                  </Button>
                </div>
              </article>
            </div>
          )}
        </div>
      </aside>
    </Card>
  );
}
