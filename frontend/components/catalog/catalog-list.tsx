import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { buildCatalogHref, type CatalogSearchParams } from '@/lib/formatters/catalog-query';
import { cn } from '@/lib/utils';

type CatalogListProps = {
  items: ContentItemCardDto[];
  currentParams: CatalogSearchParams;
  selectedItemId: string | null;
};

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentItemCardDto['content_type'], string>;

function getReadinessLabel(item: ContentItemCardDto): string {
  return item.has_text ? 'Готово к чтению и AI' : 'Текст ещё готовится';
}

function buildBibliography(item: ContentItemCardDto): string[] {
  const details = [
    item.language ? item.language.toUpperCase() : null,
    item.publication_year ? String(item.publication_year) : null,
    item.primary_file?.media_format ?? null,
  ];

  return details.filter((value): value is string => Boolean(value));
}

export function CatalogList({ items, currentParams, selectedItemId }: CatalogListProps) {
  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <Table className="catalog-table">
        <TableHeader>
          <TableRow>
            <TableHead>Материал</TableHead>
            <TableHead>Библиография</TableHead>
            <TableHead>Готовность</TableHead>
            <TableHead className="catalog-table-action-head">Переход</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const bibliography = buildBibliography(item);
            const isActive = item.id === selectedItemId;

            return (
              <TableRow key={item.id} className={cn('catalog-table-row', isActive && 'catalog-table-row-active')}>
                <TableCell className="catalog-table-main-cell">
                  <div className="catalog-row-main">
                    <div className="catalog-row-topline">
                      <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
                      {isActive ? <span className="catalog-row-selected-pill">preview</span> : null}
                    </div>
                    <div className="stack compact-gap">
                      <h3 className="catalog-row-title">
                        <Link
                          href={buildCatalogHref(currentParams, { selected: item.id })}
                          className={cn('catalog-row-select-link', isActive && 'catalog-row-select-link-active')}
                        >
                          {item.title}
                        </Link>
                      </h3>
                      <p className="catalog-row-summary">
                        {item.summary ?? 'Краткое описание ещё не подготовлено.'}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="catalog-row-meta">
                    {bibliography.length > 0 ? (
                      <span>{bibliography.join(' · ')}</span>
                    ) : (
                      <span>Метаданные ещё уточняются</span>
                    )}
                    <span>качество: {item.metadata_quality}</span>
                    {item.has_cover ? <span>есть обложка</span> : <span>без обложки</span>}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="catalog-row-status">
                    <span className={`status-pill${item.has_text ? '' : ' warn'}`}>
                      {getReadinessLabel(item)}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="catalog-table-action-cell">
                  <Link
                    href={`/items/${item.id}`}
                    className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                  >
                    Карточка
                  </Link>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
