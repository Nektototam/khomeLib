import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

type CatalogCardProps = {
  item: ContentItemCardDto;
};

export function CatalogCard({ item }: CatalogCardProps) {
  return (
    <article className="panel panel-content stack">
      <span className="kicker">{item.content_type}</span>
      <div className="stack">
        <h2 className="card-title">
          <Link href={`/items/${item.id}`}>{item.title}</Link>
        </h2>
        <div className="meta-list">
          {item.language ? <span>{item.language.toUpperCase()}</span> : null}
          {item.publication_year ? <span>{item.publication_year}</span> : null}
          <span>{item.metadata_quality}</span>
          <span>{item.has_text ? 'text ready' : 'text pending'}</span>
          {item.primary_file?.media_format ? <span>{item.primary_file.media_format}</span> : null}
        </div>
      </div>
      <p className="card-summary">{item.summary ?? 'Краткое описание ещё не подготовлено.'}</p>
      <div>
        <Link href={`/items/${item.id}`} className="link-button secondary">
          Открыть карточку
        </Link>
      </div>
    </article>
  );
}
