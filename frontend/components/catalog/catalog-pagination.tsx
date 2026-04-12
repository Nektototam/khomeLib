import Link from 'next/link';

import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatStorageUnitCount } from '@/lib/formatters/count-phrases';
import { cn } from '@/lib/utils';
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

export function CatalogPagination({ total, limit, offset, currentParams }: CatalogPaginationProps) {
  const currentPage = getPageNumber(offset, limit);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const previousOffset = Math.max(0, offset - limit);
  const nextOffset = offset + limit;
  const hasPreviousPage = offset > 0;
  const hasNextPage = nextOffset < total;

  return (
    <Card asChild className="pagination p-6">
      <nav aria-label="Пагинация каталога">
        <span className="pagination-status">
          Страница {currentPage} из {totalPages} · всего {formatStorageUnitCount(total)}
        </span>
        <div className="search-form">
          {hasPreviousPage ? (
            <Link
              prefetch={false}
              className={buttonVariants({ variant: 'secondary' })}
              href={buildCatalogHref(currentParams, { offset: previousOffset, selected: null })}
            >
              Назад
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: 'secondary' }),
                'pointer-events-none opacity-50',
              )}
              aria-disabled="true"
            >
              Назад
            </span>
          )}
          {hasNextPage ? (
            <Link
              prefetch={false}
              className={buttonVariants({ variant: 'secondary' })}
              href={buildCatalogHref(currentParams, { offset: nextOffset, selected: null })}
            >
              Дальше
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: 'secondary' }),
                'pointer-events-none opacity-50',
              )}
              aria-disabled="true"
            >
              Дальше
            </span>
          )}
        </div>
      </nav>
    </Card>
  );
}
