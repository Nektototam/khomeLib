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
    <section className="panel panel-content stack">
      <span className="kicker">semantic preview</span>
      <div className="stack semantic-header">
        <div className="meta-list">
          <span>{items.length} смысловых совпадений</span>
          <span>{`query: ${query}`}</span>
        </div>
        <p className="card-summary semantic-summary">
          Этот блок показывает материалы, найденные по semantic retrieval поверх извлечённого
          текста и embeddings.
        </p>
      </div>

      {errorMessage ? <p className="muted">Semantic search временно недоступен: {errorMessage}</p> : null}

      {!errorMessage && items.length === 0 ? (
        <p className="muted">По смысловому поиску дополнительных попаданий пока не нашлось.</p>
      ) : null}

      {items.length > 0 ? (
        <div className="grid semantic-grid">
          {items.map((item) => (
            <article key={item.chunk_id} className="panel semantic-card stack">
              <div className="stack">
                <div className="meta-list">
                  <span>{item.content_type}</span>
                  <span>{`score ${item.semantic_score.toFixed(4)}`}</span>
                </div>
                <h2 className="card-title">
                  <Link href={`/items/${item.content_item_id}`}>{item.title}</Link>
                </h2>
                <p className="card-summary">{item.snippet ?? item.reason}</p>
              </div>
              <div className="meta-list">
                <span>{item.reason}</span>
                {typeof item.locator.chunkIndex === 'number' ? (
                  <span>{`chunk #${item.locator.chunkIndex}`}</span>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}