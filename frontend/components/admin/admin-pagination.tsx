import Link from 'next/link';

import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatCountWithNoun } from '@/lib/formatters/count-phrases';
import { cn } from '@/lib/utils';

type QueryValue = string | string[] | undefined;

type AdminPaginationProps = {
  total: number;
  limit: number;
  offset: number;
  pathname: string;
  currentParams: Record<string, QueryValue>;
  label: string;
  itemNounForms?: readonly [one: string, few: string, many: string];
};

function getSingleValue(value: QueryValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function buildAdminHref(
  pathname: string,
  currentParams: Record<string, QueryValue>,
  overrides: Record<string, string | number | undefined>,
): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(currentParams)) {
    const normalized = getSingleValue(value);
    if (normalized !== undefined && normalized !== '') {
      searchParams.set(key, normalized);
    }
  }

  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === '') {
      searchParams.delete(key);
    } else {
      searchParams.set(key, String(value));
    }
  }

  const query = searchParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function AdminPagination({
  total,
  limit,
  offset,
  pathname,
  currentParams,
  label,
  itemNounForms = ['элемент', 'элемента', 'элементов'],
}: AdminPaginationProps) {
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const previousOffset = Math.max(0, offset - limit);
  const nextOffset = offset + limit;
  const hasPreviousPage = offset > 0;
  const hasNextPage = nextOffset < total;

  if (total <= limit && offset === 0) {
    return null;
  }

  return (
    <Card asChild className="pagination p-6">
      <nav aria-label={label}>
        <span className="pagination-status">
          Страница {currentPage} из {totalPages} · всего {formatCountWithNoun(total, itemNounForms)}
        </span>
        <div className="search-form">
          {hasPreviousPage ? (
            <Link
              className={buttonVariants({ variant: 'secondary' })}
              href={buildAdminHref(pathname, currentParams, { offset: previousOffset, limit })}
            >
              Назад
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: 'secondary' }),
                'opacity-50 pointer-events-none',
              )}
              aria-disabled="true"
            >
              Назад
            </span>
          )}
          {hasNextPage ? (
            <Link
              className={buttonVariants({ variant: 'secondary' })}
              href={buildAdminHref(pathname, currentParams, { offset: nextOffset, limit })}
            >
              Дальше
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: 'secondary' }),
                'opacity-50 pointer-events-none',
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
