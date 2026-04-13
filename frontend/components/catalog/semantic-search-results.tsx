import { PageSection, SectionHeader } from '@/components/ui/page-shell';

type SemanticSearchResultsProps = {
  query: string;
};

export function SemanticSearchResults({ query }: SemanticSearchResultsProps) {
  if (!query) {
    return null;
  }

  return (
    <PageSection className="semantic-panel">
      <SectionHeader
        kicker="каталог"
        title="Где именно ищет каталог"
        summary={`Запрос «${query}» применяется только к названиям, авторам, сериям, аннотациям, жанрам, ключевым словам и другим библиографическим полям каталога.`}
        copyClassName="semantic-header"
        summaryClassName="semantic-summary"
        meta={
          <>
            <span>по названию, авторам и серии</span>
            <span>поиск по содержимому — отдельно</span>
          </>
        }
      />

      <p className="muted">
        Если нужная фраза встречается только внутри текста книги, добавьте материал в личную
        библиотеку и ищите уже там.
      </p>
    </PageSection>
  );
}
