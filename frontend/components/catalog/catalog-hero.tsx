import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatStorageUnitCount } from '@/lib/formatters/count-phrases';
import {
  buildCatalogHref,
  getCatalogFilterResetChanges,
  getCatalogViewModeLabel,
  getActiveCatalogFilters,
  hasCatalogAuthorSelection,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';
import { cn } from '@/lib/utils';

type CatalogHeroProps = {
  currentParams: CatalogSearchParams;
  total?: number;
};

type CatalogResultsHeroProps = Readonly<
  CatalogHeroProps & {
    activeFilters: ReturnType<typeof getActiveCatalogFilters>;
    hasQuery: boolean;
    totalLabel: string;
  }
>;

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

  return formatStorageUnitCount(total, hasQuery ? 'results' : 'library');
}

function getResultsHeroTitle(params: CatalogSearchParams, hasQuery: boolean): string {
  if (params.author.trim()) {
    return `Результаты автора: ${params.author}`;
  }

  if (hasQuery) {
    return `Результаты по запросу «${params.q}»`;
  }

  return 'Каталог библиотеки';
}

function getResultStateHiddenFields(
  params: CatalogSearchParams,
): Array<{ name: string; value: string | number }> {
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
  ];

  for (const field of optionalFields) {
    if (field.value) {
      fields.push({ name: field.name, value: field.value });
    }
  }

  return fields;
}

function CatalogScopeNote() {
  return (
    <p className="muted catalog-scope-note">
      Каталог ищет по карточкам: название, авторы, серия — не по тексту книг. Полный текст ваших
      копий — в <Link href="/me/search">личном поиске</Link>.
    </p>
  );
}

function CatalogResultsHero({
  currentParams,
  totalLabel,
  activeFilters,
  hasQuery,
}: CatalogResultsHeroProps) {
  const title = getResultsHeroTitle(currentParams, hasQuery);
  const hiddenFields = getResultStateHiddenFields(currentParams);

  const viewModeOptions = [
    {
      label: 'Компактный список',
      href: buildCatalogHref(currentParams, { viewMode: 'compact' }),
      isActive: currentParams.viewMode === 'compact',
    },
    {
      label: 'Подробный список',
      href: buildCatalogHref(currentParams, { viewMode: 'comfortable' }),
      isActive: currentParams.viewMode === 'comfortable',
    },
  ] as const;

  return (
    <Card asChild className="catalog-hero-compact stack compact-gap p-6">
      <section>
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
            <span>
              {activeFilters.length > 0 ? `${activeFilters.length} уточнений` : 'без уточнений'}
            </span>
            <span>{getCatalogViewModeLabel(currentParams.viewMode)}</span>
            <span>группировка по языкам и сериям</span>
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
            aria-label="Поиск по каталогу: название, авторы, серия"
          />
          {hiddenFields.map((field) => (
            <input key={field.name} type="hidden" name={field.name} value={field.value} />
          ))}
          <Button type="submit" className="catalog-hero-search-button">
            Найти
          </Button>
        </form>

        <CatalogScopeNote />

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
                  className={cn(
                    'catalog-toolbar-button',
                    option.isActive && 'catalog-toolbar-button-active',
                  )}
                >
                  <Link
                    prefetch={false}
                    href={option.href}
                    aria-current={option.isActive ? 'page' : undefined}
                  >
                    {option.label}
                  </Link>
                </Button>
              ))}
            </div>
          </div>
          <div className="catalog-workspace-control-group">
            <span className="detail-fact-label">Группировка</span>
            <p className="catalog-workspace-control-note">
              Во всех режимах выдача собрана по языкам и сериям, без отдельной preview-колонки.
            </p>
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
    </Card>
  );
}

function CatalogLandingHero({
  currentParams,
  totalLabel,
  hasQuery,
}: Readonly<CatalogHeroProps & { totalLabel: string; hasQuery: boolean }>) {
  return (
    <Card asChild className="catalog-hero-compact stack compact-gap p-6">
      <section>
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
            aria-label="Поиск по каталогу: название, авторы, серия"
          />
          <input type="hidden" name="limit" value={currentParams.limit} />
          <Button type="submit" className="catalog-hero-search-button">
            Найти
          </Button>
        </form>

        <CatalogScopeNote />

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
    </Card>
  );
}

export function CatalogHero({ currentParams, total }: Readonly<CatalogHeroProps>) {
  const hasQuery = currentParams.q.length > 0;
  const activeFilters = getActiveCatalogFilters(currentParams);
  const isResultsState = hasCatalogAuthorSelection(currentParams);
  const totalLabel = buildTotalLabel(total, hasQuery);

  if (isResultsState) {
    return (
      <CatalogResultsHero
        currentParams={currentParams}
        total={total}
        activeFilters={activeFilters}
        hasQuery={hasQuery}
        totalLabel={totalLabel}
      />
    );
  }

  return (
    <CatalogLandingHero
      currentParams={currentParams}
      total={total}
      totalLabel={totalLabel}
      hasQuery={hasQuery}
    />
  );
}
