'use client';

import { useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { ContentItemsFacetsDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

const MAIN_SELECTION_DEBOUNCE_MS = 350;

export function CatalogExplorerSidebar({
  currentParams,
  facets,
  isLoading = false,
}: Readonly<CatalogExplorerSidebarProps>) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const [authorFilterValue, setAuthorFilterValue] = useState(currentParams.author);
  const [seriesFilterValue, setSeriesFilterValue] = useState(currentParams.series);

  const normalizedAuthorFilterValue = authorFilterValue.trim();
  const normalizedSeriesFilterValue = seriesFilterValue.trim();

  const reactiveMainSelectionHref = useMemo(
    () =>
      buildCatalogHref(currentParams, {
        author: normalizedAuthorFilterValue,
        series: normalizedSeriesFilterValue,
        offset: 0,
        previewMode: 'off',
        selected: null,
      }),
    [currentParams, normalizedAuthorFilterValue, normalizedSeriesFilterValue],
  );
  const hasPendingMainSelectionChanges =
    normalizedAuthorFilterValue !== currentParams.author.trim() ||
    normalizedSeriesFilterValue !== currentParams.series.trim();
  const mainSelectionStatusLabel = hasPendingMainSelectionChanges
    ? 'Обновляем подборку…'
    : isNavigating
      ? 'Обновляем список…'
      : null;

  useEffect(() => {
    setAuthorFilterValue(currentParams.author);
  }, [currentParams.author]);

  useEffect(() => {
    setSeriesFilterValue(currentParams.series);
  }, [currentParams.series]);

  useEffect(() => {
    if (
      normalizedAuthorFilterValue === currentParams.author.trim() &&
      normalizedSeriesFilterValue === currentParams.series.trim()
    ) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      startTransition(() => {
        router.replace(reactiveMainSelectionHref);
      });
    }, MAIN_SELECTION_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [
    currentParams.author,
    currentParams.series,
    normalizedAuthorFilterValue,
    normalizedSeriesFilterValue,
    reactiveMainSelectionHref,
    router,
  ]);

  const activeFilters = getActiveCatalogFilters(currentParams);
  const hasAppliedMainSelection = Boolean(currentParams.author.trim());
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

  const handleMainSelectionSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    startTransition(() => {
      router.replace(reactiveMainSelectionHref);
    });
  };

  return (
    <Card asChild className="explorer-sidebar stack p-6">
      <aside>
        <div className="stack compact-gap">
          <span className="kicker">каталог</span>
          <div className="inline-with-info">
            <h2 className="card-title explorer-section-title">Сузить выдачу</h2>
            <InfoTip
              content="Сначала выберите автора. После этого можно дополнительно сузить уже найденное по серии, жанру, году, языку и формату."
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
              content="Автор обязателен и применяется автоматически после короткой паузы. Серию можно указать дополнительно; жанр, год, язык и формат работают ниже как уточнения по уже выбранной авторской выдаче."
              label="Подробнее об основном выборе"
            />
          </div>
          <form
            action="/catalog"
            method="get"
            className="explorer-filter-form"
            onSubmit={handleMainSelectionSubmit}
          >
            {currentParams.q ? <input type="hidden" name="q" value={currentParams.q} /> : null}
            <input type="hidden" name="limit" value={currentParams.limit} />
            {currentParams.viewMode === 'compact' ? null : (
              <input type="hidden" name="view" value={currentParams.viewMode} />
            )}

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
              <article className="explorer-summary-card">
                <div className="inline-with-info">
                  <strong>Авторы</strong>
                  <InfoTip
                    content="Это уточнение по уже применённому основному выбору: показываем только тех авторов, которые доступны в текущей выборке."
                    label="Подробнее об уточнении по авторам"
                  />
                </div>
                {hasAppliedMainSelection ? (
                  <ul>
                    {authorSummary.length > 0 ? (
                      authorSummary.map((entry) => (
                        <li key={entry.value}>
                          <Link
                            prefetch={false}
                            href={buildCatalogHref(currentParams, {
                              author: entry.label,
                              offset: 0,
                              selected: null,
                            })}
                            className={[
                              'explorer-facet-link',
                              currentParams.author.trim().toLowerCase() === entry.value
                                ? 'explorer-facet-link-active'
                                : '',
                            ]
                              .join(' ')
                              .trim()}
                            aria-current={
                              currentParams.author.trim().toLowerCase() === entry.value
                                ? 'true'
                                : undefined
                            }
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    ) : (
                      <li>
                        {authorSummary.length > 0
                          ? 'Нет совпадений в текущей выдаче'
                          : 'Нет данных'}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="muted">Появится после основного выбора.</p>
                )}
              </article>
              <article className="explorer-summary-card">
                <div className="inline-with-info">
                  <strong>Серии</strong>
                  <InfoTip
                    content="Это уточнение по уже применённому основному выбору: показываем только те циклы, которые доступны в текущей выборке."
                    label="Подробнее об уточнении по сериям"
                  />
                </div>
                {hasAppliedMainSelection ? (
                  <ul>
                    {seriesSummary.length > 0 ? (
                      seriesSummary.map((entry) => (
                        <li key={entry.value}>
                          <Link
                            prefetch={false}
                            href={buildCatalogHref(currentParams, {
                              series: entry.label,
                              offset: 0,
                              selected: null,
                            })}
                            className={[
                              'explorer-facet-link',
                              currentParams.series.trim().toLowerCase() === entry.value
                                ? 'explorer-facet-link-active'
                                : '',
                            ]
                              .join(' ')
                              .trim()}
                            aria-current={
                              currentParams.series.trim().toLowerCase() === entry.value
                                ? 'true'
                                : undefined
                            }
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    ) : (
                      <li>
                        {seriesSummary.length > 0
                          ? 'Нет совпадений в текущей выдаче'
                          : 'Нет данных'}
                      </li>
                    )}
                  </ul>
                ) : (
                  <p className="muted">Появится после основного выбора.</p>
                )}
              </article>
              <article className="explorer-summary-card">
                <div className="inline-with-info">
                  <strong>Жанры</strong>
                  <InfoTip
                    content="Жанры работают как уточнение по текущей выборке, а не как отдельный текстовый поиск."
                    label="Подробнее об уточнении по жанрам"
                  />
                </div>
                {hasAppliedMainSelection ? (
                  <ul>
                    {genreSummary.length > 0 ? (
                      genreSummary.map((entry) => (
                        <li key={entry.value}>
                          <Link
                            prefetch={false}
                            href={buildCatalogHref(currentParams, {
                              genre: entry.label,
                              offset: 0,
                              selected: null,
                            })}
                            className={[
                              'explorer-facet-link',
                              currentParams.genre.trim().toLowerCase() === entry.value
                                ? 'explorer-facet-link-active'
                                : '',
                            ]
                              .join(' ')
                              .trim()}
                            aria-current={
                              currentParams.genre.trim().toLowerCase() === entry.value
                                ? 'true'
                                : undefined
                            }
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    ) : (
                      <li>Нет данных</li>
                    )}
                  </ul>
                ) : (
                  <p className="muted">Появится после основного выбора.</p>
                )}
              </article>
              <article className="explorer-summary-card">
                <div className="inline-with-info">
                  <strong>Годы</strong>
                  <InfoTip
                    content="Годы показывают, какие издания доступны внутри уже выбранного набора результатов."
                    label="Подробнее об уточнении по годам"
                  />
                </div>
                {hasAppliedMainSelection ? (
                  <ul>
                    {yearSummary.length > 0 ? (
                      yearSummary.map((entry) => (
                        <li key={entry.value}>
                          <Link
                            prefetch={false}
                            href={buildCatalogHref(currentParams, {
                              publicationYear: entry.value,
                              offset: 0,
                              selected: null,
                            })}
                            className={[
                              'explorer-facet-link',
                              currentParams.publicationYear.trim() === entry.value
                                ? 'explorer-facet-link-active'
                                : '',
                            ]
                              .join(' ')
                              .trim()}
                            aria-current={
                              currentParams.publicationYear.trim() === entry.value
                                ? 'true'
                                : undefined
                            }
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    ) : (
                      <li>Нет данных</li>
                    )}
                  </ul>
                ) : (
                  <p className="muted">Появится после основного выбора.</p>
                )}
              </article>
              <article className="explorer-summary-card">
                <div className="inline-with-info">
                  <strong>Языки</strong>
                  <InfoTip
                    content="Языки уточняют текущую выборку и помогают быстро сузить смешанные результаты."
                    label="Подробнее об уточнении по языкам"
                  />
                </div>
                {hasAppliedMainSelection ? (
                  <ul>
                    {languageSummary.length > 0 ? (
                      languageSummary.map((entry) => (
                        <li key={entry.value}>
                          <Link
                            prefetch={false}
                            href={buildCatalogHref(currentParams, {
                              language: entry.value,
                              offset: 0,
                              selected: null,
                            })}
                            className={[
                              'explorer-facet-link',
                              currentParams.language.trim().toLowerCase() === entry.value
                                ? 'explorer-facet-link-active'
                                : '',
                            ]
                              .join(' ')
                              .trim()}
                            aria-current={
                              currentParams.language.trim().toLowerCase() === entry.value
                                ? 'true'
                                : undefined
                            }
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    ) : (
                      <li>Нет данных</li>
                    )}
                  </ul>
                ) : (
                  <p className="muted">Появится после основного выбора.</p>
                )}
              </article>
              <article className="explorer-summary-card">
                <div className="inline-with-info">
                  <strong>Форматы</strong>
                  <InfoTip
                    content="Форматы тоже работают как уточнение по выборке: удобно отделять fb2, epub и pdf внутри текущих результатов."
                    label="Подробнее об уточнении по форматам"
                  />
                </div>
                {hasAppliedMainSelection ? (
                  <ul>
                    {formatSummary.length > 0 ? (
                      formatSummary.map((entry) => (
                        <li key={entry.value}>
                          <Link
                            prefetch={false}
                            href={buildCatalogHref(currentParams, {
                              mediaFormat: entry.value,
                              offset: 0,
                              selected: null,
                            })}
                            className={[
                              'explorer-facet-link',
                              currentParams.mediaFormat.trim().toLowerCase() === entry.value
                                ? 'explorer-facet-link-active'
                                : '',
                            ]
                              .join(' ')
                              .trim()}
                            aria-current={
                              currentParams.mediaFormat.trim().toLowerCase() === entry.value
                                ? 'true'
                                : undefined
                            }
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    ) : (
                      <li>Нет данных</li>
                    )}
                  </ul>
                ) : (
                  <p className="muted">Появится после основного выбора.</p>
                )}
              </article>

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
