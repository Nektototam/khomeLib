import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { getCatalogCardReadiness } from '@/lib/formatters/catalog-readiness';
import type { ContentItemCardDto } from '@/lib/types/content-items';

type CatalogCardProps = {
  item: ContentItemCardDto;
};

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentItemCardDto['content_type'], string>;

export function CatalogCard({ item }: CatalogCardProps) {
  const readiness = getCatalogCardReadiness(item);

  return (
    <Card asChild className="stack catalog-card p-6">
      <article>
        <div className="catalog-card-topline">
          <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
          {readiness ? (
            <div className="inline-with-info">
              <span className={`status-pill${readiness.tone === 'warn' ? ' warn' : ''}`}>
                {readiness.label}
              </span>
              <InfoTip
                content={readiness.description}
                label={`Подробнее о статусе: ${readiness.label}`}
              />
            </div>
          ) : null}
        </div>

        <div className="catalog-card-cover" aria-hidden="true">
          <span className="catalog-card-cover-mark">
            {item.content_type === 'book' ? 'B' : 'D'}
          </span>
        </div>

        <div className="stack catalog-card-copy">
          <h2 className="card-title">
            <Link href={`/items/${item.id}`}>{item.title}</Link>
          </h2>
          <div className="meta-list">
            {item.language ? <span>{item.language.toUpperCase()}</span> : null}
            {item.publication_year ? <span>{item.publication_year}</span> : null}
            {item.primary_file?.media_format ? <span>{item.primary_file.media_format}</span> : null}
            {item.has_cover ? <span>есть обложка</span> : null}
          </div>
        </div>
        <p className="card-summary">{item.summary ?? 'Краткое описание ещё не подготовлено.'}</p>
        <div className="catalog-card-actions">
          <Button asChild variant="secondary">
            <Link href={`/items/${item.id}`}>Открыть карточку</Link>
          </Button>
        </div>
      </article>
    </Card>
  );
}
