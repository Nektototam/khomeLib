import Link from 'next/link';

import {
  buildCatalogHref,
  getPageNumber,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type CatalogPaginationProps = {
  total: number;
  limit: number;
  offset: number;
  currentParams: CatalogSearchParams;
};

export function CatalogPagination({
  total,
  limit,
  offset,
  currentParams,
}: CatalogPaginationProps) {
  const currentPage = getPageNumber(offset, limit);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const previousOffset = Math.max(0, offset - limit);
  const nextOffset = offset + limit;
  const hasPreviousPage = offset > 0;
  const hasNextPage = nextOffset < total;

  return (
    <nav className="panel panel-content pagination" aria-label="Пагинация каталога">
      <span className="pagination-status">
        Страница {currentPage} из {totalPages} · всего {total} записей
      </span>
      <div className="search-form">
        {hasPreviousPage ? (
          <Link
            className="link-button secondary"
            href={buildCatalogHref(currentParams, { offset: previousOffset })}
          >
            Назад
          </Link>
        ) : (
          <span className="link-button secondary" aria-disabled="true">
            Назад
          </span>
        )}
        {hasNextPage ? (
          <Link
            className="link-button secondary"
            href={buildCatalogHref(currentParams, { offset: nextOffset })}
          >
            Дальше
          </Link>
        ) : (
          <span className="link-button secondary" aria-disabled="true">
            Дальше
          </span>
        )}
      </div>
    </nav>
  );
}
