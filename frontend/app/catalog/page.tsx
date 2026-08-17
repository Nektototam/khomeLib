import { Suspense } from 'react';
import Link from 'next/link';

import { CatalogExplorerSidebar } from '@/components/catalog/catalog-explorer-sidebar';
import { CatalogHero } from '@/components/catalog/catalog-hero';
import { CatalogList } from '@/components/catalog/catalog-list';
import { CatalogLoadingShell } from '@/components/catalog/catalog-loading-shell';
import { CatalogPagination } from '@/components/catalog/catalog-pagination';
import { CatalogWorkspace } from '@/components/catalog/catalog-workspace';
import { SemanticSearchResults } from '@/components/catalog/semantic-search-results';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { InfoTip } from '@/components/ui/info-tip';
import { listContentItems } from '@/lib/api/content-items';
import { ApiError } from '@/lib/api/client';
import { formatStorageUnitCount } from '@/lib/formatters/count-phrases';
import {
  buildCatalogHref,
  getCatalogViewModeLabel,
  type CatalogSearchParams,
  type CatalogActiveFilter,
  getActiveCatalogFilters,
  hasCatalogAuthorSelection,
  normalizeCatalogSearchParams,
} from '@/lib/formatters/catalog-query';
import type { PaginatedContentItemsResponse } from '@/lib/types/content-items';

export const dynamic = 'force-dynamic';

type CatalogPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

type CatalogExplorerSectionProps = {
  currentParams: CatalogSearchParams;
  activeFilters: CatalogActiveFilter[];
  hasActiveConstraints: boolean;
  response: PaginatedContentItemsResponse;
};

type CatalogExplorerContentProps = {
  currentParams: CatalogSearchParams;
  activeFilters: CatalogActiveFilter[];
  hasActiveConstraints: boolean;
  response: PaginatedContentItemsResponse;
};

type CatalogResultsDescriptor = {
  title: string;
  summary: string;
  seriesSummary: string | null;
};

const emptyCatalogFacets = {
  authors: [],
  series: [],
  genres: [],
  years: [],
  languages: [],
  formats: [],
};

async function loadCatalogListData(currentParams: CatalogSearchParams) {
  return listContentItems({
    q: currentParams.q,
    author: currentParams.author || undefined,
    series: currentParams.series || undefined,
    genre: currentParams.genre || undefined,
    publicationYear: currentParams.publicationYear
      ? Number.parseInt(currentParams.publicationYear, 10)
      : undefined,
    contentType: currentParams.contentType || undefined,
    language: currentParams.language || undefined,
    mediaFormat: currentParams.mediaFormat || undefined,
    hasText: currentParams.hasText === '' ? undefined : currentParams.hasText === 'true',
    metadataQuality: currentParams.metadataQuality || undefined,
    limit: currentParams.limit,
    offset: currentParams.offset,
  });
}

function buildResultsDescriptor(
  currentParams: CatalogSearchParams,
  response: PaginatedContentItemsResponse,
): CatalogResultsDescriptor {
  const languageCount = new Set(
    response.items.map((item) => item.language?.trim().toLowerCase() || 'unknown'),
  ).size;
  const seriesCount = new Set(
    response.items
      .map((item) => item.series_name?.trim())
      .filter((value): value is string => Boolean(value)),
  ).size;
  const standaloneCount = response.items.filter((item) => !item.series_name?.trim()).length;
  const standaloneSummary = standaloneCount > 0 ? ` · ${standaloneCount} вне серий` : '';
  const groupingSummary = `${languageCount} языков · ${seriesCount} серий${standaloneSummary}`;

  if (currentParams.author.trim()) {
    return {
      title: `Результаты автора: ${currentParams.author}`,
      summary:
        'Выдача в обоих режимах собрана по языкам и сериям; название книги сразу открывает карточку.',
      seriesSummary: groupingSummary,
    };
  }

  return {
    title: currentParams.q ? 'Результаты каталога' : 'Каталог библиотеки',
    summary:
      'Компактный и подробный режимы используют одну и ту же обязательную группировку по языкам и сериям.',
    seriesSummary: groupingSummary,
  };
}

function CatalogSemanticSection({
  currentParams,
}: Readonly<{ currentParams: CatalogSearchParams }>) {
  if (!currentParams.q) {
    return null;
  }

  return <SemanticSearchResults query={currentParams.q} />;
}

function CatalogGatedEmpty({
  currentParams,
  hasActiveConstraints,
}: Readonly<{
  currentParams: CatalogSearchParams;
  hasActiveConstraints: boolean;
}>) {
  const query = currentParams.q.trim();

  return (
    <EmptyState
      kicker="каталог"
      title="Сначала выберите автора"
      description={
        query
          ? `Запрос «${query}» сохранён. Выберите автора слева, чтобы открыть список. Каталог ищет по карточкам, не по тексту книг.`
          : 'Общий каталог не показывает всю библиотеку сразу. Выберите автора слева — затем можно уточнить серию, название, жанр и язык. Поиск здесь идёт по карточкам, не по тексту книг.'
      }
      action={
        hasActiveConstraints ? (
          <Button asChild variant="secondary">
            <Link prefetch={false} href="/catalog">
              Сбросить поиск
            </Link>
          </Button>
        ) : undefined
      }
    />
  );
}

function CatalogExplorerContent({
  currentParams,
  activeFilters,
  hasActiveConstraints,
  response,
}: Readonly<CatalogExplorerContentProps>) {
  if (response.total === 0) {
    return (
      <CatalogWorkspace>
        <CatalogExplorerSidebar currentParams={currentParams} facets={response.facets} />
        <EmptyState
          kicker="каталог"
          title={hasActiveConstraints ? 'Ничего не найдено' : 'Каталог пока пуст'}
          description={
            hasActiveConstraints
              ? 'Попробуйте другого автора, снимите часть уточнений или очистите текущий набор условий.'
              : 'Как только книги и документы появятся в библиотеке, они будут показаны здесь.'
          }
          action={
            hasActiveConstraints ? (
              <Button asChild variant="secondary">
                <Link prefetch={false} href="/catalog">
                  Сбросить поиск
                </Link>
              </Button>
            ) : undefined
          }
        />
      </CatalogWorkspace>
    );
  }

  if (currentParams.offset >= response.total && currentParams.offset > 0) {
    return (
      <CatalogWorkspace>
        <CatalogExplorerSidebar currentParams={currentParams} facets={response.facets} />
        <EmptyState
          kicker="каталог"
          title="Страница больше недоступна"
          description="Вероятно, поисковый запрос или размер выдачи изменились. Вернитесь на первую страницу."
          action={
            <Button asChild>
              <Link
                prefetch={false}
                href={buildCatalogHref(currentParams, {
                  offset: 0,
                  previewMode: 'off',
                  selected: null,
                })}
              >
                На первую страницу
              </Link>
            </Button>
          }
        />
      </CatalogWorkspace>
    );
  }

  const resultsDescriptor = buildResultsDescriptor(currentParams, response);

  return (
    <>
      <CatalogWorkspace>
        <CatalogExplorerSidebar currentParams={currentParams} facets={response.facets} />

        <Card asChild className="catalog-results catalog-results-panel p-6">
          <section>
            <div className="explorer-results-header">
              <div className="explorer-results-title-row">
                <span className="kicker">выдача</span>
                <InfoTip
                  content={resultsDescriptor.summary}
                  label="Подробнее о текущем режиме выдачи"
                />
              </div>

              <h2 className="explorer-results-title">{resultsDescriptor.title}</h2>

              <div className="explorer-results-meta" aria-label="Сводка текущей выдачи каталога">
                <span className="explorer-results-meta-item">
                  {formatStorageUnitCount(response.total)}
                </span>
                <span className="explorer-results-meta-item">
                  {currentParams.q ? `по запросу «${currentParams.q}»` : 'без поискового запроса'}
                </span>
                <span className="explorer-results-meta-item">
                  {activeFilters.length > 0
                    ? `${activeFilters.length} условий`
                    : 'без дополнительных условий'}
                </span>
                {resultsDescriptor.seriesSummary ? (
                  <span className="explorer-results-meta-item">
                    {resultsDescriptor.seriesSummary}
                  </span>
                ) : null}
                <span className="explorer-results-meta-item">
                  {getCatalogViewModeLabel(currentParams.viewMode)}
                </span>
              </div>
            </div>

            <CatalogList items={response.items} currentParams={currentParams} />
          </section>
        </Card>
      </CatalogWorkspace>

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
}: Readonly<CatalogExplorerSectionProps>) {
  return (
    <CatalogExplorerContent
      currentParams={currentParams}
      activeFilters={activeFilters}
      hasActiveConstraints={hasActiveConstraints}
      response={response}
    />
  );
}

export default async function CatalogPage({ searchParams }: Readonly<CatalogPageProps>) {
  const currentParams = normalizeCatalogSearchParams((await searchParams) ?? {});
  const activeFilters = getActiveCatalogFilters(currentParams);
  const hasActiveConstraints = Boolean(currentParams.q) || activeFilters.length > 0;
  const hasAuthorSelection = hasCatalogAuthorSelection(currentParams);

  if (!hasAuthorSelection) {
    return (
      <div className="stack">
        <CatalogHero currentParams={currentParams} />
        <CatalogWorkspace>
          <CatalogExplorerSidebar currentParams={currentParams} facets={emptyCatalogFacets} />
          <CatalogGatedEmpty
            currentParams={currentParams}
            hasActiveConstraints={hasActiveConstraints}
          />
        </CatalogWorkspace>
      </div>
    );
  }

  try {
    const listData = await loadCatalogListData(currentParams);

    return (
      <div className="stack">
        <CatalogHero currentParams={currentParams} total={listData.total} />

        <Suspense
          fallback={
            currentParams.q ? (
              <CatalogLoadingShell
                currentParams={currentParams}
                includeHero={false}
                includeExplorer={false}
                showSemanticHint
              />
            ) : null
          }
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
        : 'Не удалось загрузить список материалов с сервера библиотеки.';

    return (
      <div className="stack">
        <CatalogHero currentParams={currentParams} />
        <ErrorState title="Каталог недоступен" description={message} />
      </div>
    );
  }
}

