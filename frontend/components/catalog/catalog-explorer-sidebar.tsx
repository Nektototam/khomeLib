'use client';

import { useEffect, useMemo, useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { ContentItemsFacetsDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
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
    () => buildCatalogHref(currentParams, {
      author: normalizedAuthorFilterValue,
      series: normalizedSeriesFilterValue,
      offset: 0,
      selected: null,
    }),
    [currentParams, normalizedAuthorFilterValue, normalizedSeriesFilterValue],
  );
  const hasPendingMainSelectionChanges =
    normalizedAuthorFilterValue !== currentParams.author.trim()
    || normalizedSeriesFilterValue !== currentParams.series.trim();
  const mainSelectionStatusLabel = hasPendingMainSelectionChanges
    ? 'Применяем основной выбор…'
    : isNavigating
      ? 'Обновляем выдачу…'
      : null;

  useEffect(() => {
    setAuthorFilterValue(currentParams.author);
  }, [currentParams.author]);

  useEffect(() => {
    setSeriesFilterValue(currentParams.series);
  }, [currentParams.series]);

  useEffect(() => {
    if (
      normalizedAuthorFilterValue === currentParams.author.trim()
      && normalizedSeriesFilterValue === currentParams.series.trim()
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
  const hasAppliedMainSelection = Boolean(currentParams.q) || activeFilters.length > 0;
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
    <aside className="panel panel-content explorer-sidebar stack">
      <div className="stack compact-gap">
        <span className="kicker">filters</span>
        <h2 className="card-title explorer-section-title">Сузить выдачу</h2>
        <p className="card-summary">
          Сначала задайте основной выбор, а ниже уточняйте его через facets.
          Боковая панель больше не подменяет собой второй поиск поверх уже полученных уточнений.
        </p>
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
        <span className="detail-fact-label">Основной выбор</span>
        <form action="/catalog" method="get" className="explorer-filter-form" onSubmit={handleMainSelectionSubmit}>
          {currentParams.q ? <input type="hidden" name="q" value={currentParams.q} /> : null}
          <input type="hidden" name="limit" value={currentParams.limit} />
          {currentParams.viewMode === 'compact' ? null : (
            <input type="hidden" name="view" value={currentParams.viewMode} />
          )}
          {currentParams.previewMode === 'off' ? null : (
            <input type="hidden" name="preview" value={currentParams.previewMode} />
          )}

          <label className="form-field">
            <span>Автор</span>
            <Input
              name="author"
              value={authorFilterValue}
              onChange={(event) => setAuthorFilterValue(event.target.value)}
              placeholder="Стругацкий, Le Guin"
            />
          </label>

          <label className="form-field">
            <span>Серия</span>
            <Input
              name="series"
              value={seriesFilterValue}
              onChange={(event) => setSeriesFilterValue(event.target.value)}
              placeholder="Мир Полудня, Земноморье"
            />
          </label>

          <p className="muted">
            Жанр, год, язык и формат выбираются ниже как уточнения по уже применённой выборке.
            Автор и серия применяются автоматически через короткую паузу после ввода.
          </p>

          {mainSelectionStatusLabel ? (
            <p className="explorer-filter-status" role="status" aria-live="polite">
              <span className="explorer-filter-status-dot" aria-hidden="true" />
              {mainSelectionStatusLabel}
            </p>
          ) : null}

          <div className="explorer-filter-actions">
            <Button type="submit">Применить</Button>
            <Button asChild variant="secondary">
              <Link prefetch={false} href={clearHref}>Сбросить всё</Link>
            </Button>
          </div>
        </form>
      </div>

      <div className="stack compact-gap">
        <span className="detail-fact-label">Уточнения по выборке</span>
        {isLoading ? (
          <article className="explorer-summary-card">
            <strong>Facets появятся после загрузки</strong>
            <p className="card-summary">
              Как только каталог загрузит результаты, здесь появятся быстрые списки
              по авторам, сериям, жанрам, годам, языкам и форматам.
            </p>
          </article>
        ) : (
          <div className="explorer-summary-list">
            <article className="explorer-summary-card">
              <strong>Авторы</strong>
              <p className="card-summary">
                Это уточнение по уже применённому основному выбору: показываем авторов,
                которые доступны в текущей выборке.
              </p>
              {hasAppliedMainSelection ? (
                <ul>
                  {authorSummary.length > 0
                    ? authorSummary.map((entry) => (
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
                              currentParams.author.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                            ].join(' ').trim()}
                            aria-current={currentParams.author.trim().toLowerCase() === entry.value ? 'true' : undefined}
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    : <li>{authorSummary.length > 0 ? 'Нет совпадений в текущей выдаче' : 'Нет данных'}</li>}
                </ul>
              ) : (
                <p className="muted">Сначала задайте основной выбор — тогда покажем доступных авторов как уточнение.</p>
              )}
            </article>
            <article className="explorer-summary-card">
              <strong>Серии</strong>
              <p className="card-summary">
                Это уточнение по уже применённому основному выбору: показываем циклы,
                которые доступны в текущей выборке.
              </p>
              {hasAppliedMainSelection ? (
                <ul>
                  {seriesSummary.length > 0
                    ? seriesSummary.map((entry) => (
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
                              currentParams.series.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                            ].join(' ').trim()}
                            aria-current={currentParams.series.trim().toLowerCase() === entry.value ? 'true' : undefined}
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    : <li>{seriesSummary.length > 0 ? 'Нет совпадений в текущей выдаче' : 'Нет данных'}</li>}
                </ul>
              ) : (
                <p className="muted">Сначала задайте основной выбор — тогда покажем доступные серии как уточнение.</p>
              )}
            </article>
            <article className="explorer-summary-card">
              <strong>Жанры</strong>
              <p className="card-summary">
                Жанры работают как уточнение по текущей выборке, а не как отдельный текстовый поиск.
              </p>
              {hasAppliedMainSelection ? (
                <ul>
                  {genreSummary.length > 0
                    ? genreSummary.map((entry) => (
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
                              currentParams.genre.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                            ].join(' ').trim()}
                            aria-current={currentParams.genre.trim().toLowerCase() === entry.value ? 'true' : undefined}
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    : <li>Нет данных</li>}
                </ul>
              ) : (
                <p className="muted">Сначала задайте основной выбор — тогда покажем доступные жанры как уточнение.</p>
              )}
            </article>
            <article className="explorer-summary-card">
              <strong>Годы</strong>
              <p className="card-summary">
                Годы показывают, какие издания доступны внутри уже выбранного набора результатов.
              </p>
              {hasAppliedMainSelection ? (
                <ul>
                  {yearSummary.length > 0
                    ? yearSummary.map((entry) => (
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
                              currentParams.publicationYear.trim() === entry.value ? 'explorer-facet-link-active' : '',
                            ].join(' ').trim()}
                            aria-current={currentParams.publicationYear.trim() === entry.value ? 'true' : undefined}
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    : <li>Нет данных</li>}
                </ul>
              ) : (
                <p className="muted">Сначала задайте основной выбор — тогда покажем доступные годы как уточнение.</p>
              )}
            </article>
            <article className="explorer-summary-card">
              <strong>Языки</strong>
              <p className="card-summary">
                Языки уточняют текущую выборку и помогают быстро сузить смешанные результаты.
              </p>
              {hasAppliedMainSelection ? (
                <ul>
                  {languageSummary.length > 0
                    ? languageSummary.map((entry) => (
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
                              currentParams.language.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                            ].join(' ').trim()}
                            aria-current={currentParams.language.trim().toLowerCase() === entry.value ? 'true' : undefined}
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    : <li>Нет данных</li>}
                </ul>
              ) : (
                <p className="muted">Сначала задайте основной выбор — тогда покажем доступные языки как уточнение.</p>
              )}
            </article>
            <article className="explorer-summary-card">
              <strong>Форматы</strong>
              <p className="card-summary">
                Форматы тоже работают как уточнение по выборке: удобно отделять `fb2`, `epub` и `pdf` внутри текущих результатов.
              </p>
              {hasAppliedMainSelection ? (
                <ul>
                  {formatSummary.length > 0
                    ? formatSummary.map((entry) => (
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
                              currentParams.mediaFormat.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                            ].join(' ').trim()}
                            aria-current={currentParams.mediaFormat.trim().toLowerCase() === entry.value ? 'true' : undefined}
                          >
                            {entry.label} · {entry.count}
                          </Link>
                        </li>
                      ))
                    : <li>Нет данных</li>}
                </ul>
              ) : (
                <p className="muted">Сначала задайте основной выбор — тогда покажем доступные форматы как уточнение.</p>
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
  );
}
