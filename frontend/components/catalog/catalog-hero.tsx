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
    return 'Каталог доступен локально';
  }

  return `${total} ${hasQuery ? 'записей в выдаче' : 'записей в корпусе'}`;
}

function getResultsHeroTitle(params: CatalogSearchParams, hasQuery: boolean, isAuthorBibliographyMode: boolean): string {
  if (isAuthorBibliographyMode) {
    return `Произведения автора: ${params.author}`;
  }

  if (hasQuery) {
    return `Результаты по запросу «${params.q}»`;
  }

  return 'Рабочий каталог библиотеки';
}

function getResultsHeroSummary(isAuthorBibliographyMode: boolean): string {
  if (isAuthorBibliographyMode) {
    return 'Для автора центр каталога переключается в плотную библиографию: книги собраны по сериям и показывают только то, что нужно для быстрого выбора произведения.';
  }

  return 'Общий каталог ищет по названию, автору, серии, жанру и другим библиотечным полям. Если нужно искать внутри текста, откройте поиск по своей библиотеке.';
}

function getResultsControlNote(isTableView: boolean, isAuthorBibliographyMode: boolean): string {
  if (isTableView) {
    return 'Таблица помогает быстро сравнивать записи по названию, авторам, сведениям об издании и статусу.';
  }

  if (isAuthorBibliographyMode) {
    return 'В режиме автора список ведёт себя как рабочая библиография: порядок внутри серии виден сразу, а быстрые действия встроены прямо в строку.';
  }

  return 'Сначала сузьте выдачу, потом сравните записи в списке и при необходимости откройте боковую панель справа.';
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
  const summary = getResultsHeroSummary(isAuthorBibliographyMode);
  const controlNote = getResultsControlNote(isTableView, isAuthorBibliographyMode);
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
    <section className="panel panel-content catalog-workspace-hero stack">
      <div className="catalog-workspace-toolbar">
        <div className="stack compact-gap catalog-workspace-copy">
          <span className="kicker">каталог</span>
          <h1 className="detail-title">{title}</h1>
          <p className="muted catalog-workspace-summary">{summary}</p>
        </div>

        <div className="section-heading-meta catalog-workspace-meta">
          <span>{totalLabel}</span>
          <span>поиск по библиотечным полям</span>
          <span>{activeFilters.length > 0 ? `${activeFilters.length} активных условий` : 'без дополнительных условий'}</span>
          <span>{getCatalogViewModeLabel(currentParams.viewMode)}</span>
          <span>{getCatalogPreviewModeLabel(currentParams.previewMode)}</span>
        </div>
      </div>

      <form action="/catalog" method="get" className="search-form">
        <Input
          id="catalog-query"
          type="search"
          name="q"
          defaultValue={currentParams.q}
          className="flex-1 basis-[320px]"
          placeholder="Например: Стругацкие, ISBN, философия стоиков"
          aria-label="Поиск по локальной библиотеке"
        />
        {hiddenFields.map((field) => (
          <input key={field.name} type="hidden" name={field.name} value={field.value} />
        ))}
        <Button type="submit">Найти</Button>
      </form>

      <div className="catalog-workspace-controls" aria-label="Управление представлением каталога">
        <div className="catalog-workspace-control-group">
          <span className="detail-fact-label">Модель выдачи</span>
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
            <span className="detail-fact-label">Режим автора</span>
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
        <p className="muted catalog-workspace-control-note">{controlNote}</p>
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
    <section className="panel panel-content hero-panel">
      <div className="hero-grid">
        <div className="stack hero-copy">
          <span className="kicker">каталог</span>
          <h1 className="hero-title">
            {hasQuery ? `Ищем по библиотеке: «${currentParams.q}»` : 'Найдите книгу, документ или тему'}
          </h1>
          <p className="hero-summary">
            Общий каталог помогает находить книги по названию, автору, серии, жанру
            и другим библиотечным полям. Поиск по содержимому работает отдельно — в личной библиотеке.
          </p>

          <ul className="hero-feature-points" aria-label="Что можно сделать в каталоге">
            <li className="hero-feature-point">Искать по названию, автору, серии и жанру</li>
            <li className="hero-feature-point">Быстро сравнивать результаты в рабочем списке</li>
            <li className="hero-feature-point">Переходить к карточке и чтению, когда запись уже найдена</li>
          </ul>
        </div>

        <div className="hero-search-card">
          <form action="/catalog" method="get" className="stack hero-search-form">
            <label className="hero-search-label" htmlFor="catalog-query">
              Что ищем?
            </label>
            <div className="hero-search-row">
              <Input
                id="catalog-query"
                type="search"
                name="q"
                defaultValue={currentParams.q}
                className="hero-search-input flex-1 basis-[320px]"
                placeholder="Например: философия стоиков, Roadside Picnic, PDF manuals"
                aria-label="Поиск по локальной библиотеке"
              />
              <input type="hidden" name="limit" value={currentParams.limit} />
              <Button type="submit" size="lg" className="hero-search-button">Найти</Button>
            </div>
          </form>

          <div className="stack compact-gap">
            <span className="hero-suggestions-label">Быстрый старт</span>
            <div className="hero-suggestions">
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
          </div>

          <div className="hero-meta-list">
            <span>{totalLabel}</span>
            <span>{hasQuery ? 'поиск идёт по библиотечным полям' : 'поиск работает без входа'}</span>
          </div>
        </div>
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