type CatalogSearchFormProps = {
  defaultQuery: string;
  pageSize: number;
};

export function CatalogSearchForm({ defaultQuery, pageSize }: CatalogSearchFormProps) {
  return (
    <section className="panel panel-content stack">
      <span className="kicker">catalog search</span>
      <p className="card-summary semantic-summary">
        Обычный каталог ищет по метаданным, а ниже дополнительно показывается смысловой preview
        по извлечённому тексту.
      </p>
      <form action="/" method="get" className="search-form">
        <input
          type="search"
          name="q"
          defaultValue={defaultQuery}
          className="search-input"
          placeholder="Например: Stoic, Picnic, заметки"
          aria-label="Простой текстовый поиск по каталогу"
        />
        <input type="hidden" name="limit" value={pageSize} />
        <button type="submit" className="button">
          Найти
        </button>
      </form>
    </section>
  );
}
