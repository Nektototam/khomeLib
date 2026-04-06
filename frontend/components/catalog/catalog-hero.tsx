import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  buildCatalogHref,
  getCatalogFilterResetChanges,
  hasCatalogAuthorGroupingChoice,
  getCatalogPreviewModeLabel,
  getCatalogViewModeLabel,
  getActiveCatalogFilters,
  shouldUseAuthorBibliographyMode,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';
import { cn } from '@/lib/utils';

type CatalogHeroProps = {
  currentParams: CatalogSearchParams;
  total?: number;
};

type CatalogResultsHeroProps = Readonly<CatalogHeroProps & {
  activeFilters: ReturnType<typeof getActiveCatalogFilters>;
  hasQuery: boolean;
  isTableView: boolean;
  isPreviewSplit: boolean;
  hasAuthorGroupingChoice: boolean;
  isAuthorBibliographyMode: boolean;
  totalLabel: string;
}>;

const suggestedQueries = [
  'мрачная короткая фантастика',
  'Stoicism',
  'PDF документы',
  'Пикник на обочине',
];

function buildTotalLabel(total: number | undefined, hasQuery: boolean): string {
  if (typeof total !== 'number') {
    return 'Каталог готов';
  }

  return `${total} ${hasQuery ? 'записей в выдаче' : 'записей в библиотеке'}`;
}

function getResultsHeroTitle(params: CatalogSearchParams, hasQuery: boolean, isAuthorBibliographyMode: boolean): string {
  if (isAuthorBibliographyMode) {
    return `Произведения автора: ${params.author}`;
  }

  if (hasQuery) {
    return `Результаты по запросу «${params.q}»`;
  }

  return 'Каталог библиотеки';
}

function getResultStateHiddenFields(params: CatalogSearchParams): Array<{ name: string; value: string | number }> {
  const fields: Array<{ name: string; value: string | number }> = [
    { name: 'offset', value: 0 },
    { name: 'limit', value: params.limit },
  ];

  const optionalFields: Array<{ name: string; value: string | undefined }> = [
    { name: 'author', value: params.author || undefined },
    { name: 'series', value: params.series || undefined },
    { name: 'genre', value: params.genre || undefined },
    { name: 'publication_year', value: params.publicationYear || undefined },
    { name: 'content_type', value: params.contentType || undefined },
    { name: 'language', value: params.language || undefined },
    { name: 'media_format', value: params.mediaFormat || undefined },
    { name: 'has_text', value: params.hasText || undefined },
    { name: 'metadata_quality', value: params.metadataQuality || undefined },
    { name: 'view', value: params.viewMode !== 'compact' ? params.viewMode : undefined },
    { name: 'preview', value: params.previewMode !== 'off' ? params.previewMode : undefined },
    { name: 'group', value: params.groupingMode !== 'auto' ? params.groupingMode : undefined },
  ];

  for (const field of optionalFields) {
    if (field.value) {
      fields.push({ name: field.name, value: field.value });
    }
  }

  return fields;
}

function CatalogResultsHero({
  currentParams,
  totalLabel,
  activeFilters,
  hasQuery,
  isTableView,
  isPreviewSplit,
  hasAuthorGroupingChoice,
  isAuthorBibliographyMode,
}: CatalogResultsHeroProps) {
  const title = getResultsHeroTitle(currentParams, hasQuery, isAuthorBibliographyMode);
  const hiddenFields = getResultStateHiddenFields(currentParams);

  const viewModeOptions = [
    {
      label: 'Плотный список',
      href: buildCatalogHref(currentParams, { viewMode: 'compact' }),
      isActive: currentParams.viewMode === 'compact',
    },
    {
      label: 'Комфортный список',
      href: buildCatalogHref(currentParams, { viewMode: 'comfortable' }),
      isActive: currentParams.viewMode === 'comfortable',
    },
    {
      label: 'Таблица',
      href: buildCatalogHref(currentParams, { viewMode: 'table' }),
      isActive: isTableView,
    },
  ] as const;

  const groupingModeOptions = hasAuthorGroupingChoice
    ? [
        {
          label: 'Библиография автора',
          href: buildCatalogHref(currentParams, { groupingMode: 'author' }),
          isActive: isAuthorBibliographyMode,
        },
        {
          label: 'Обычный список',
          href: buildCatalogHref(currentParams, { groupingMode: 'list' }),
          isActive: !isAuthorBibliographyMode,
        },
      ] as const
    : null;

  const previewModeOptions = [
    {
      label: 'Без панели',
      href: buildCatalogHref(currentParams, { previewMode: 'off', selected: null }),
      isActive: !isPreviewSplit,
    },
    {
      label: 'Панель справа',
      href: buildCatalogHref(currentParams, { previewMode: 'split' }),
      isActive: isPreviewSplit,
    },
  ] as const;

  return (
    <section className="panel panel-content catalog-hero-compact stack compact-gap">
      <div className="catalog-hero-compact-header">
        <div className="stack compact-gap catalog-hero-compact-copy">
          <div className="catalog-hero-kickers">
            <span className="kicker">каталог</span>
          </div>
          <h1 className="catalog-hero-title">{title}</h1>
        </div>

        <div className="catalog-hero-meta-list" aria-label="Сводка каталога">
          <span>{totalLabel}</span>
          <span>по названию, авторам и серии</span>
          <span>{activeFilters.length > 0 ? `${activeFilters.length} уточнений` : 'без уточнений'}</span>
          <span>{getCatalogViewModeLabel(currentParams.viewMode)}</span>
          <span>{getCatalogPreviewModeLabel(currentParams.previewMode)}</span>
        </div>
      </div>

      <form action="/catalog" method="get" className="catalog-hero-search-row">
        <Input
          id="catalog-query"
          type="search"
          name="q"
          defaultValue={currentParams.q}
          className="catalog-hero-search-input"
          placeholder="Например: Стругацкие, ISBN, философия стоиков"
          aria-label="Поиск по локальной библиотеке"
        />
        {hiddenFields.map((field) => (
          <input key={field.name} type="hidden" name={field.name} value={field.value} />
        ))}
        <Button type="submit" className="catalog-hero-search-button">Найти</Button>
      </form>

      <div className="catalog-hero-toolbar" aria-label="Управление представлением каталога">
        <div className="catalog-workspace-control-group">
          <span className="detail-fact-label">Как показать</span>
          <div className="catalog-toolbar-segmented catalog-toolbar-segmented-buttons">
            {viewModeOptions.map((option) => (
              <Button
                key={option.label}
                asChild
                size="sm"
                variant={option.isActive ? 'default' : 'secondary'}
                className={cn('catalog-toolbar-button', option.isActive && 'catalog-toolbar-button-active')}
              >
                <Link prefetch={false} href={option.href} aria-current={option.isActive ? 'page' : undefined}>
                  {option.label}
                </Link>
              </Button>
            ))}
          </div>
        </div>
        {groupingModeOptions ? (
          <div className="catalog-workspace-control-group">
            <span className="detail-fact-label">Для автора</span>
            <div className="catalog-toolbar-segmented catalog-toolbar-segmented-buttons">
              {groupingModeOptions.map((option) => (
                <Button
                  key={option.label}
                  asChild
                  size="sm"
                  variant={option.isActive ? 'default' : 'secondary'}
                  className={cn('catalog-toolbar-button', option.isActive && 'catalog-toolbar-button-active')}
                >
                  <Link prefetch={false} href={option.href} aria-current={option.isActive ? 'page' : undefined}>
                    {option.label}
                  </Link>
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="catalog-workspace-control-group">
          <span className="detail-fact-label">Быстрый просмотр</span>
          <div className="catalog-toolbar-segmented catalog-toolbar-segmented-buttons">
            {previewModeOptions.map((option) => (
              <Button
                key={option.label}
                asChild
                size="sm"
                variant={option.isActive ? 'default' : 'secondary'}
                className={cn('catalog-toolbar-button', option.isActive && 'catalog-toolbar-button-active')}
              >
                <Link prefetch={false} href={option.href} aria-current={option.isActive ? 'page' : undefined}>
                  {option.label}
                </Link>
              </Button>
            ))}
          </div>
        </div>
      </div>

      {activeFilters.length > 0 ? (
        <div className="explorer-filter-pills" aria-label="Текущий выбор и уточнения каталога">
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
      ) : null}
    </section>
  );
}

function CatalogLandingHero({ currentParams, totalLabel, hasQuery }: Readonly<CatalogHeroProps & { totalLabel: string; hasQuery: boolean }>) {
  return (
    <section className="panel panel-content catalog-hero-compact stack compact-gap">
      <div className="catalog-hero-compact-header">
        <div className="stack compact-gap catalog-hero-compact-copy">
          <div className="catalog-hero-kickers">
            <span className="kicker">каталог</span>
          </div>
          <h1 className="catalog-hero-title">
            {hasQuery ? `Ищем по библиотеке: «${currentParams.q}»` : 'Каталог библиотеки'}
          </h1>
        </div>

        <div className="catalog-hero-meta-list" aria-label="Сводка каталога">
          <span>{totalLabel}</span>
          <span>{hasQuery ? 'по названию, авторам и серии' : 'работает без входа'}</span>
        </div>
      </div>

      <form action="/catalog" method="get" className="catalog-hero-search-row">
        <Input
          id="catalog-query"
          type="search"
          name="q"
          defaultValue={currentParams.q}
          className="catalog-hero-search-input"
          placeholder="Например: философия стоиков, Roadside Picnic, PDF manuals"
          aria-label="Поиск по локальной библиотеке"
        />
        <input type="hidden" name="limit" value={currentParams.limit} />
        <Button type="submit" className="catalog-hero-search-button">Найти</Button>
      </form>

      <div className="catalog-hero-suggestions" aria-label="Быстрые примеры поиска">
        {suggestedQueries.map((query) => (
          <Link
            key={query}
            prefetch={false}
            href={buildCatalogHref(currentParams, {
              q: query,
              offset: 0,
              contentType: '',
              language: '',
              mediaFormat: '',
              hasText: '',
              metadataQuality: '',
              selected: null,
            })}
            className="hero-suggestion-chip"
          >
            {query}
          </Link>
        ))}
      </div>
    </section>
  );
}

export function CatalogHero({ currentParams, total }: Readonly<CatalogHeroProps>) {
  const hasQuery = currentParams.q.length > 0;
  const activeFilters = getActiveCatalogFilters(currentParams);
  const isResultsState = hasQuery || activeFilters.length > 0;
  const isTableView = currentParams.viewMode === 'table';
  const isPreviewSplit = currentParams.previewMode === 'split';
  const hasAuthorGroupingChoice = hasCatalogAuthorGroupingChoice(currentParams);
  const isAuthorBibliographyMode = shouldUseAuthorBibliographyMode(currentParams);
  const totalLabel = buildTotalLabel(total, hasQuery);

  if (isResultsState) {
    return (
      <CatalogResultsHero
        currentParams={currentParams}
        total={total}
        activeFilters={activeFilters}
        hasQuery={hasQuery}
        isTableView={isTableView}
        isPreviewSplit={isPreviewSplit}
        hasAuthorGroupingChoice={hasAuthorGroupingChoice}
        isAuthorBibliographyMode={isAuthorBibliographyMode}
        totalLabel={totalLabel}
      />
    );
  }

  return <CatalogLandingHero currentParams={currentParams} total={total} totalLabel={totalLabel} hasQuery={hasQuery} />;
}