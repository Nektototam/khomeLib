import { Card } from '@/components/ui/card';

type SemanticSearchResultsProps = {
  query: string;
};

export function SemanticSearchResults({ query }: SemanticSearchResultsProps) {
  if (!query) {
    return null;
  }

  return (
    <Card asChild className="stack semantic-panel p-6">
      <section>
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy semantic-header">
            <span className="kicker">каталог</span>
            <h2 className="detail-title">Где именно ищет каталог</h2>
            <p className="card-summary semantic-summary">
              Запрос «{query}» применяется только к названиям, авторам, сериям, аннотациям, жанрам,
              ключевым словам и другим библиографическим полям каталога.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>по названию, авторам и серии</span>
            <span>поиск по содержимому — отдельно</span>
          </div>
        </div>

        <p className="muted">
          Если нужная фраза встречается только внутри текста книги, добавьте материал в личную
          библиотеку и ищите уже там.
        </p>
      </section>
    </Card>
  );
}
