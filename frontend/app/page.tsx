import Link from 'next/link';

import { CatalogList } from '@/components/catalog/catalog-list';
import { CatalogPagination } from '@/components/catalog/catalog-pagination';
import { CatalogSearchForm } from '@/components/catalog/catalog-search-form';
import { SemanticSearchResults } from '@/components/catalog/semantic-search-results';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { listContentItems, searchSemanticContent } from '@/lib/api/content-items';
import { ApiError } from '@/lib/api/client';
import {
  buildCatalogHref,
  normalizeCatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type CatalogPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const currentParams = normalizeCatalogSearchParams((await searchParams) ?? {});

  try {
    const response = await listContentItems(currentParams);
    let semanticResults = null;
    let semanticError: string | null = null;

    if (currentParams.q) {
      try {
        semanticResults = await searchSemanticContent({
          query: currentParams.q,
          limit: Math.min(currentParams.limit, 4),
        });
      } catch (error) {
        semanticError =
          error instanceof ApiError ? error.message : 'Не удалось загрузить semantic preview.';
      }
    }

    if (response.total === 0) {
      return (
        <div className="stack">
          <CatalogSearchForm defaultQuery={currentParams.q} pageSize={currentParams.limit} />
          <SemanticSearchResults
            query={currentParams.q}
            items={semanticResults?.items ?? []}
            errorMessage={semanticError}
          />
          <EmptyState
            title={currentParams.q ? 'Ничего не найдено' : 'Каталог пока пуст'}
            description={
              currentParams.q
                ? 'Попробуйте другой запрос или сбросьте поиск.'
                : 'Сначала выполните ingest, чтобы в каталоге появились материалы.'
            }
            action={
              currentParams.q ? (
                <Link href="/" className="link-button secondary">
                  Сбросить поиск
                </Link>
              ) : undefined
            }
          />
        </div>
      );
    }

    if (currentParams.offset >= response.total && currentParams.offset > 0) {
      return (
        <div className="stack">
          <CatalogSearchForm defaultQuery={currentParams.q} pageSize={currentParams.limit} />
          <EmptyState
            title="Страница больше недоступна"
            description="Вероятно, поисковый запрос или размер выдачи изменились. Вернитесь на первую страницу."
            action={
              <Link
                href={buildCatalogHref(currentParams, { offset: 0 })}
                className="link-button"
              >
                На первую страницу
              </Link>
            }
          />
        </div>
      );
    }

    return (
      <div className="stack">
        <CatalogSearchForm defaultQuery={currentParams.q} pageSize={currentParams.limit} />
        <SemanticSearchResults
          query={currentParams.q}
          items={semanticResults?.items ?? []}
          errorMessage={semanticError}
        />
        <section className="panel panel-content stack">
          <span className="kicker">catalog</span>
          <div className="meta-list">
            <span>{response.total} записей</span>
            <span>{currentParams.q ? `query: ${currentParams.q}` : 'без фильтров'}</span>
            <span>анонимный доступ</span>
          </div>
          <CatalogList items={response.items} />
        </section>
        <CatalogPagination
          total={response.total}
          limit={response.limit}
          offset={response.offset}
          currentParams={currentParams}
        />
      </div>
    );
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : 'Не удалось загрузить список материалов из backend API.';

    return (
      <div className="stack">
        <CatalogSearchForm defaultQuery={currentParams.q} pageSize={currentParams.limit} />
        <ErrorState title="Каталог недоступен" description={message} />
      </div>
    );
  }
}