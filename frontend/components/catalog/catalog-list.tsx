import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { buttonVariants } from '@/components/ui/button';
import { buildCatalogHref, type CatalogSearchParams } from '@/lib/formatters/catalog-query';
import { getCatalogCardReadiness } from '@/lib/formatters/catalog-readiness';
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

function buildBibliography(item: ContentItemCardDto): string[] {
  const details = [
    item.language ? item.language.toUpperCase() : null,
    item.publication_year ? String(item.publication_year) : null,
    item.primary_file?.media_format ?? null,
  ];

  return details.filter((value): value is string => Boolean(value));
}

function getPrimaryAuthors(item: ContentItemCardDto): string[] {
  const contributors = item.contributors ?? [];
  const authors = contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : contributors;
  return visibleContributors.map((contributor) => contributor.display_name).filter(Boolean);
}

function buildSeriesLabel(item: ContentItemCardDto): string | null {
  if (!item.series_name) {
    return null;
  }

  if (typeof item.series_position === 'number' && Number.isFinite(item.series_position)) {
    return `#${item.series_position} · ${item.series_name}`;
  }

  return item.series_name;
}

type CatalogGroup = {
  key: string;
  title: string;
  description: string;
  items: ContentItemCardDto[];
};

function buildCatalogGroups(items: ContentItemCardDto[]): CatalogGroup[] {
  const seriesGroups = new Map<string, CatalogGroup>();
  const standaloneItems: ContentItemCardDto[] = [];

  for (const item of items) {
    const normalizedSeries = item.series_name?.trim();
    if (!normalizedSeries) {
      standaloneItems.push(item);
      continue;
    }

    const groupKey = normalizedSeries.toLowerCase();
    const existing = seriesGroups.get(groupKey);
    if (existing) {
      existing.items.push(item);
      continue;
    }

    seriesGroups.set(groupKey, {
      key: `series:${groupKey}`,
      title: normalizedSeries,
      description: 'Материалы этой серии в текущем окне выдачи',
      items: [item],
    });
  }

  const orderedSeriesGroups = [...seriesGroups.values()]
    .sort((left, right) => left.title.localeCompare(right.title, 'ru'))
    .map((group) => ({
      ...group,
      items: [...group.items].sort((left, right) => {
        const leftPosition = typeof left.series_position === 'number' ? left.series_position : Number.MAX_SAFE_INTEGER;
        const rightPosition = typeof right.series_position === 'number' ? right.series_position : Number.MAX_SAFE_INTEGER;

        if (leftPosition !== rightPosition) {
          return leftPosition - rightPosition;
        }

        return left.title.localeCompare(right.title, 'ru');
      }),
    }));

  if (standaloneItems.length > 0) {
    orderedSeriesGroups.push({
      key: 'standalone',
      title: 'Отдельные книги и документы',
      description: 'Материалы без обнаруженной серии',
      items: [...standaloneItems].sort((left, right) => left.title.localeCompare(right.title, 'ru')),
    });
  }

  return orderedSeriesGroups;
}

export function CatalogList({ items, currentParams, selectedItemId }: CatalogListProps) {
  const groups = buildCatalogGroups(items);

  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <div className="catalog-group-list">
        {groups.map((group) => (
          <section key={group.key} className="catalog-group" aria-label={group.title}>
            <div className="catalog-group-header">
              <div className="stack compact-gap">
                <span className="kicker">{group.key.startsWith('series:') ? 'series' : 'catalog slice'}</span>
                <h3 className="card-title catalog-group-title">{group.title}</h3>
                <p className="muted catalog-group-description">{group.description}</p>
              </div>
              <span className="catalog-group-count">{group.items.length}</span>
            </div>

            <div className="catalog-compact-list">
              {group.items.map((item) => {
                const bibliography = buildBibliography(item);
                const isActive = item.id === selectedItemId;
                const readiness = getCatalogCardReadiness(item);
                const primaryAuthors = getPrimaryAuthors(item);
                const seriesLabel = buildSeriesLabel(item);

                return (
                  <article key={item.id} className={cn('catalog-compact-item', isActive && 'catalog-compact-item-active')}>
                    <div className="catalog-compact-main">
                      <div className="catalog-row-topline">
                        <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
                        {seriesLabel ? <span className="catalog-inline-pill">{seriesLabel}</span> : null}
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
                        <p className="catalog-compact-authors">
                          {primaryAuthors.length > 0 ? primaryAuthors.join(', ') : 'Автор не указан'}
                        </p>
                        <p className="catalog-row-summary">
                          {item.summary ?? 'Краткое описание ещё не подготовлено.'}
                        </p>
                      </div>
                      <div className="catalog-compact-meta">
                        {bibliography.length > 0 ? (
                          <span>{bibliography.join(' · ')}</span>
                        ) : (
                          <span>Метаданные ещё уточняются</span>
                        )}
                        <span>качество: {item.metadata_quality}</span>
                        {item.has_cover ? <span>есть обложка</span> : <span>без обложки</span>}
                      </div>
                    </div>
                    <div className="catalog-compact-side">
                      <span className={`status-pill${readiness.tone === 'warn' ? ' warn' : ''}`}>
                        {readiness.label}
                      </span>
                      <Link
                        href={`/items/${item.id}`}
                        className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'catalog-row-action')}
                      >
                        Карточка
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}
