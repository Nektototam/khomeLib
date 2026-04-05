import Link from 'next/link';

import type { SemanticSearchResultDto } from '@/lib/types/content-items';

type SemanticSearchResultsProps = {
  query: string;
  items: SemanticSearchResultDto[];
  errorMessage?: string | null;
};

export function SemanticSearchResults({
  query,
  items,
  errorMessage,
}: SemanticSearchResultsProps) {
  if (!query) {
    return null;
  }

  return (
    <section className="panel panel-content stack semantic-panel">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy semantic-header">
          <span className="kicker">semantic assist</span>
          <h2 className="detail-title">Похожие по смыслу</h2>
          <p className="card-summary semantic-summary">
            Этот блок показывает материалы, найденные не по буквальному совпадению, а по смысловой
            близости к запросу «{query}».
          </p>
        </div>
        <div className="section-heading-meta">
          <span>{items.length} совпадений</span>
          <span>AI-подсказка по запросу</span>
        </div>
      </div>

      {errorMessage ? (
        <p className="muted">Смысловой поиск временно недоступен: {errorMessage}</p>
      ) : null}

      {!errorMessage && items.length === 0 ? (
        <p className="muted">
          По смысловому поиску дополнительных попаданий пока не нашлось, но обычный каталог ниже
          всё равно покажет все доступные совпадения.
        </p>
      ) : null}

      {items.length > 0 ? (
        <div className="grid semantic-grid">
          {items.map((item) => (
            <article key={item.chunk_id} className="panel semantic-card stack">
              <div className="stack">
                <div className="meta-list">
                  <span>{item.content_type === 'book' ? 'Книга' : 'Документ'}</span>
                  <span>{`semantic score ${item.semantic_score.toFixed(3)}`}</span>
                </div>
                <h2 className="card-title">
                  <Link href={`/items/${item.content_item_id}`}>{item.title}</Link>
                </h2>
                <p className="card-summary">{item.snippet ?? item.reason}</p>
              </div>
              <div className="meta-list">
                <span>{item.reason}</span>
                {typeof item.locator.chunkIndex === 'number' ? (
                  <span>{`место #${item.locator.chunkIndex + 1}`}</span>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}