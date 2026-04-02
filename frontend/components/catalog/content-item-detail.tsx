import type { ContentItemDetailDto } from '@/lib/types/content-items';
import Link from 'next/link';

type ContentItemDetailProps = {
  item: ContentItemDetailDto;
};

export function ContentItemDetail({ item }: ContentItemDetailProps) {
  return (
    <section className="panel panel-content detail-layout">
      <header className="detail-header">
        <span className="kicker">{item.content_type}</span>
        <h2 className="detail-title">{item.title}</h2>
        <div className="meta-list">
          <span>{item.metadata_quality}</span>
          {item.genres.length > 0 ? <span>{item.genres.join(', ')}</span> : null}
          {item.tags.length > 0 ? <span>{item.tags.join(', ')}</span> : null}
        </div>
        <div>
          <Link href={`/items/${item.id}/read`} className="link-button">
            Читать
          </Link>
        </div>
      </header>
      <div className="definition-list">
        {item.summary ? (
          <div className="definition-row">
            <dt>Summary</dt>
            <dd>{item.summary}</dd>
          </div>
        ) : null}
        {item.annotation ? (
          <div className="definition-row">
            <dt>Annotation</dt>
            <dd>{item.annotation}</dd>
          </div>
        ) : null}
        {item.description ? (
          <div className="definition-row">
            <dt>Description</dt>
            <dd>{item.description}</dd>
          </div>
        ) : null}
        {!item.summary && !item.annotation && !item.description ? (
          <div className="definition-row">
            <dt>Описание</dt>
            <dd>Подробные метаданные для этого материала пока не подготовлены.</dd>
          </div>
        ) : null}
      </div>
    </section>
  );
}
