import { Suspense, use, type ReactNode } from 'react';
import Link from 'next/link';

import { CatalogExplorerSidebar } from '@/components/catalog/catalog-explorer-sidebar';
import { CatalogHero } from '@/components/catalog/catalog-hero';
import { CatalogList } from '@/components/catalog/catalog-list';
import { CatalogLoadingShell } from '@/components/catalog/catalog-loading-shell';
import { CatalogPagination } from '@/components/catalog/catalog-pagination';
import { CatalogPreviewPane } from '@/components/catalog/catalog-preview-pane';
import { SemanticSearchResults } from '@/components/catalog/semantic-search-results';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import {
  getContentItemDetail,
  getContentItemTextStatus,
  listContentItems,
} from '@/lib/api/content-items';
import { ApiError } from '@/lib/api/client';
import {
  buildCatalogHref,
  hasCatalogAuthorGroupingChoice,
  getCatalogPreviewModeLabel,
  getCatalogViewModeLabel,
  type CatalogSearchParams,
  type CatalogActiveFilter,
  getActiveCatalogFilters,
  normalizeCatalogSearchParams,
  shouldUseAuthorBibliographyMode,
} from '@/lib/formatters/catalog-query';
import type {
  ContentItemCardDto,
  ContentItemDetailDto,
  PaginatedContentItemsResponse,
  TextStatusDto,
} from '@/lib/types/content-items';

export const dynamic = 'force-dynamic';

type CatalogPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

type CatalogExplorerSectionProps = {
  currentParams: CatalogSearchParams;
  activeFilters: CatalogActiveFilter[];
  hasActiveConstraints: boolean;
  response: PaginatedContentItemsResponse;
  prefetchedPreviewPromise?: Promise<{
    detail: ContentItemDetailDto | null;
    textStatus: TextStatusDto | null;
    previewErrorMessage: string | null;
  }> | null;
};

type CatalogPreviewSectionProps = {
  selectedItem: ContentItemCardDto | null;
  previewPromise: Promise<{
    detail: ContentItemDetailDto | null;
    textStatus: TextStatusDto | null;
    previewErrorMessage: string | null;
  }> | null;
};

type CatalogPreviewSectionData = {
  detail: ContentItemDetailDto | null;
  textStatus: TextStatusDto | null;
  previewErrorMessage: string | null;
};

type CatalogExplorerContentProps = {
  currentParams: CatalogSearchParams;
  activeFilters: CatalogActiveFilter[];
  hasActiveConstraints: boolean;
  response: PaginatedContentItemsResponse;
  previewNode: ReactNode | null;
};

type CatalogResultsDescriptor = {
  title: string;
  summary: string;
  modeLabel: string;
  seriesSummary: string | null;
};

async function loadCatalogListData(currentParams: CatalogSearchParams) {
  return listContentItems({
    q: currentParams.q,
    author: currentParams.author || undefined,
    series: currentParams.series || undefined,
    genre: currentParams.genre || undefined,
    publicationYear: currentParams.publicationYear ? Number.parseInt(currentParams.publicationYear, 10) : undefined,
    contentType: currentParams.contentType || undefined,
    language: currentParams.language || undefined,
    mediaFormat: currentParams.mediaFormat || undefined,
    hasText:
      currentParams.hasText === '' ? undefined : currentParams.hasText === 'true',
    metadataQuality: currentParams.metadataQuality || undefined,
    limit: currentParams.limit,
    offset: currentParams.offset,
  });
}

async function loadPreviewSectionData(selectedItemId: string) {
  let previewDetail: ContentItemDetailDto | null = null;
  let previewTextStatus: TextStatusDto | null = null;
  let previewErrorMessage: string | null = null;

  const [detailResult, textStatusResult] = await Promise.allSettled([
    getContentItemDetail(selectedItemId),
    getContentItemTextStatus(selectedItemId),
  ]);

  if (detailResult.status === 'fulfilled') {
    previewDetail = detailResult.value;
  } else {
    previewErrorMessage = 'Подробности временно недоступны; пока показываем основную информацию из выдачи.';
  }

  if (textStatusResult.status === 'fulfilled') {
    previewTextStatus = textStatusResult.value;
  }

  return {
    detail: previewDetail,
    textStatus: previewTextStatus,
    previewErrorMessage,
  };
}

function getExplorerLayoutClass(isPreviewSplit: boolean): string {
  return isPreviewSplit ? 'explorer-layout explorer-layout-with-preview' : 'explorer-layout';
}

function buildResultsDescriptor(
  currentParams: CatalogSearchParams,
  response: PaginatedContentItemsResponse,
): CatalogResultsDescriptor {
  const isAuthorBibliographyMode = shouldUseAuthorBibliographyMode(currentParams);
  const authorSeriesCount = new Set(
    response.items.map((item) => item.series_name?.trim()).filter((value): value is string => Boolean(value)),
  ).size;
  const authorStandaloneCount = response.items.filter((item) => !item.series_name?.trim()).length;

  if (currentParams.viewMode === 'table') {
    return {
      title: currentParams.q ? 'Результаты каталога' : 'Рабочий каталог библиотеки',
      summary: 'Табличный режим помогает быстро сравнивать записи по названию, авторам, данным об издании и статусу.',
      modeLabel: 'результаты',
      seriesSummary: null,
    };
  }

  if (isAuthorBibliographyMode) {
    return {
      title: `Произведения автора: ${currentParams.author}`,
      summary: 'Список сгруппирован как рабочая библиография автора: сначала серии, затем отдельные книги и документы без цикла.',
      modeLabel: 'авторская библиография',
      seriesSummary:
        `${authorSeriesCount > 0 ? `${authorSeriesCount} серий` : 'без серий'}${authorStandaloneCount > 0 ? ` · ${authorStandaloneCount} вне серий` : ''}`,
    };
  }

  if (hasCatalogAuthorGroupingChoice(currentParams)) {
    return {
      title: `Результаты автора: ${currentParams.author}`,
      summary: 'Показываем обычный список без группировки по сериям: удобно, когда хочется просматривать все найденные книги автора подряд.',
      modeLabel: 'обычный список автора',
      seriesSummary: null,
    };
  }

  return {
    title: currentParams.q ? 'Результаты каталога' : 'Рабочий каталог библиотеки',
    summary: currentParams.q
      ? 'Сначала сузьте выдачу, затем сравните записи и при необходимости откройте быстрый просмотр.'
      : 'Здесь удобно фильтровать, сравнивать результаты и переходить к карточке нужной книги.',
    modeLabel: 'результаты',
    seriesSummary: null,
  };
}

function buildPreviewPromise(
  isPreviewSplit: boolean,
  selectedListItem: ContentItemCardDto | null,
  prefetchedPreviewPromise?: Promise<CatalogPreviewSectionData> | null,
): Promise<CatalogPreviewSectionData> | null {
  if (prefetchedPreviewPromise) {
    return prefetchedPreviewPromise;
  }

  if (!isPreviewSplit) {
    return null;
  }

  if (selectedListItem) {
    return loadPreviewSectionData(selectedListItem.id);
  }

  return Promise.resolve({
    detail: null,
    textStatus: null,
    previewErrorMessage: null,
  });
}

async function buildTestPreviewData(
  previewMode: CatalogSearchParams['previewMode'],
  selectedListItem: ContentItemCardDto | null,
): Promise<CatalogPreviewSectionData | null> {
  if (previewMode !== 'split') {
    return null;
  }

  if (!selectedListItem) {
    return { detail: null, textStatus: null, previewErrorMessage: null };
  }

  return loadPreviewSectionData(selectedListItem.id);
}

function CatalogSemanticSection({ currentParams }: Readonly<{ currentParams: CatalogSearchParams }>) {
  if (!currentParams.q) {
    return null;
  }

  return <SemanticSearchResults query={currentParams.q} />;
}

function CatalogPreviewContent({
  currentParams,
  selectedItem,
  previewData,
}: Readonly<{
  currentParams: CatalogSearchParams;
  selectedItem: ContentItemCardDto | null;
  previewData: CatalogPreviewSectionData | null;
}>) {
  if (!selectedItem || previewData === null) {
    return (
      <CatalogPreviewPane
        selectedItem={null}
        detail={null}
        textStatus={null}
        closeHref={buildCatalogHref(currentParams, { previewMode: 'off', selected: null })}
      />
    );
  }

  return (
    <CatalogPreviewPane
      selectedItem={selectedItem}
      detail={previewData.detail}
      textStatus={previewData.textStatus}
      previewErrorMessage={previewData.previewErrorMessage}
      closeHref={buildCatalogHref(currentParams, { previewMode: 'off', selected: null })}
    />
  );
}

function CatalogPreviewSection({ currentParams, selectedItem, previewPromise }: Readonly<CatalogPreviewSectionProps & { currentParams: CatalogSearchParams }>) {
  if (previewPromise === null) {
    return <CatalogPreviewContent currentParams={currentParams} selectedItem={null} previewData={null} />;
  }

  const previewData = use(previewPromise);

  return <CatalogPreviewContent currentParams={currentParams} selectedItem={selectedItem} previewData={previewData} />;
}

function CatalogExplorerContent({
  currentParams,
  activeFilters,
  hasActiveConstraints,
  response,
  previewNode,
}: Readonly<CatalogExplorerContentProps>) {
  const isPreviewSplit = currentParams.previewMode === 'split';
  const layoutClassName = getExplorerLayoutClass(isPreviewSplit);

  if (response.total === 0) {
    return (
      <section className={layoutClassName} aria-label="Рабочий explorer каталога">
        <CatalogExplorerSidebar
          currentParams={currentParams}
          facets={response.facets}
        />

        <EmptyState
          title={hasActiveConstraints ? 'Ничего не найдено' : 'Каталог пока пуст'}
          description={
            hasActiveConstraints
              ? 'Попробуйте другой запрос, снимите часть уточнений или очистите текущий набор условий.'
              : 'Сначала выполните ingest, чтобы в каталоге появились материалы.'
          }
          action={
            hasActiveConstraints ? (
              <Button asChild variant="secondary">
                <Link prefetch={false} href="/catalog">Сбросить поиск</Link>
              </Button>
            ) : undefined
          }
        />
      </section>
    );
  }

  if (currentParams.offset >= response.total && currentParams.offset > 0) {
    return (
      <section className={layoutClassName} aria-label="Рабочий explorer каталога">
        <CatalogExplorerSidebar
          currentParams={currentParams}
          facets={response.facets}
        />

        <EmptyState
          title="Страница больше недоступна"
          description="Вероятно, поисковый запрос или размер выдачи изменились. Вернитесь на первую страницу."
          action={
            <Button asChild>
              <Link prefetch={false} href={buildCatalogHref(currentParams, { offset: 0, selected: null })}>На первую страницу</Link>
            </Button>
          }
        />
      </section>
    );
  }

  const selectedListItem =
    response.items.find((item) => item.id === currentParams.selected) ?? null;
  const resultsDescriptor = buildResultsDescriptor(currentParams, response);
  const previewDockedNode = isPreviewSplit ? <div className="explorer-preview-docked">{previewNode}</div> : null;

  return (
    <>
      <section className={layoutClassName} aria-label="Рабочий explorer каталога">
        <CatalogExplorerSidebar
          currentParams={currentParams}
          facets={response.facets}
        />

        <section className="panel panel-content stack explorer-results">
          <div className="section-heading">
            <div className="stack compact-gap section-heading-copy">
              <span className="kicker">catalog explorer</span>
              <span className="kicker">{resultsDescriptor.modeLabel}</span>
              <h2 className="detail-title">{resultsDescriptor.title}</h2>
              <p className="card-summary section-summary-text">{resultsDescriptor.summary}</p>
            </div>
            <div className="section-heading-meta">
              <span>{response.total} записей</span>
              <span>{currentParams.q ? `по запросу «${currentParams.q}»` : 'без поискового запроса'}</span>
              <span>{activeFilters.length > 0 ? `${activeFilters.length} условий` : 'дополнительные условия не заданы'}</span>
              {resultsDescriptor.seriesSummary ? <span>{resultsDescriptor.seriesSummary}</span> : null}
              <span>{getCatalogViewModeLabel(currentParams.viewMode)}</span>
              <span>{getCatalogPreviewModeLabel(currentParams.previewMode)}</span>
            </div>
          </div>
          <CatalogList
            items={response.items}
            currentParams={currentParams}
            selectedItemId={selectedListItem?.id ?? null}
          />
        </section>

        {previewDockedNode}
      </section>

      <CatalogPagination
        total={response.total}
        limit={response.limit}
        offset={response.offset}
        currentParams={currentParams}
      />
    </>
  );
}

function CatalogExplorerSection({
  currentParams,
  activeFilters,
  hasActiveConstraints,
  response,
  prefetchedPreviewPromise,
}: Readonly<CatalogExplorerSectionProps>) {
  const isPreviewSplit = currentParams.previewMode === 'split';
  const selectedListItem =
    response.items.find((item) => item.id === currentParams.selected) ?? null;
  const previewPromise = buildPreviewPromise(isPreviewSplit, selectedListItem, prefetchedPreviewPromise);
  const previewFallbackMessage = selectedListItem
    ? 'Загружаем подробный preview выбранной записи…'
    : null;
  const previewNode = isPreviewSplit ? (
    <Suspense
      fallback={
        <CatalogPreviewPane
          selectedItem={selectedListItem}
          detail={null}
          textStatus={null}
          previewErrorMessage={previewFallbackMessage}
          closeHref={buildCatalogHref(currentParams, { previewMode: 'off', selected: null })}
        />
      }
    >
      <CatalogPreviewSection
        currentParams={currentParams}
        selectedItem={selectedListItem}
        previewPromise={previewPromise}
      />
    </Suspense>
  ) : null;

  return (
    <CatalogExplorerContent
      currentParams={currentParams}
      activeFilters={activeFilters}
      hasActiveConstraints={hasActiveConstraints}
      response={response}
      previewNode={previewNode}
    />
  );
}

export default async function CatalogPage({ searchParams }: Readonly<CatalogPageProps>) {
  const currentParams = normalizeCatalogSearchParams((await searchParams) ?? {});
  const activeFilters = getActiveCatalogFilters(currentParams);
  const hasActiveConstraints = Boolean(currentParams.q) || activeFilters.length > 0;
  const listPromise = loadCatalogListData(currentParams);
  const isTestEnv = process.env.NODE_ENV === 'test';

  try {
    const listData = await listPromise;

    if (isTestEnv) {
      const selectedListItem =
        listData.items.find((item) => item.id === currentParams.selected) ?? null;
      const previewData = await buildTestPreviewData(currentParams.previewMode, selectedListItem);

      return (
        <div className="stack">
          <CatalogHero currentParams={currentParams} total={listData.total} />

          {currentParams.q ? <CatalogSemanticSection currentParams={currentParams} /> : null}

          <CatalogExplorerContent
            currentParams={currentParams}
            activeFilters={activeFilters}
            hasActiveConstraints={hasActiveConstraints}
            response={listData}
            previewNode={
              <CatalogPreviewContent
                currentParams={currentParams}
                selectedItem={selectedListItem}
                previewData={previewData}
              />
            }
          />
        </div>
      );
    }

    return (
      <div className="stack">
        <CatalogHero currentParams={currentParams} total={listData.total} />

        <Suspense
          fallback={currentParams.q ? (
            <CatalogLoadingShell
              currentParams={currentParams}
              includeHero={false}
              includeExplorer={false}
              showSemanticHint
            />
          ) : null}
        >
          <CatalogSemanticSection currentParams={currentParams} />
        </Suspense>

        <CatalogExplorerSection
          currentParams={currentParams}
          activeFilters={activeFilters}
          hasActiveConstraints={hasActiveConstraints}
          response={listData}
        />
      </div>
    );
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : 'Не удалось загрузить список материалов из backend API.';

    return (
      <section className="explorer-layout" aria-label="Рабочий explorer каталога">
        <CatalogHero currentParams={currentParams} />
        <ErrorState title="Каталог недоступен" description={message} />
      </section>
    );
  }
}