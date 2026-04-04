type CatalogSearchFormProps = {
  defaultQuery: string;
  pageSize: number;
};

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CatalogSearchForm({ defaultQuery, pageSize }: CatalogSearchFormProps) {
  return (
    <section className="panel panel-content stack">
      <span className="kicker">catalog search</span>
      <p className="card-summary semantic-summary">
        Обычный каталог ищет по метаданным, а ниже дополнительно показывается смысловой preview
        по извлечённому тексту.
      </p>
      <form action="/" method="get" className="search-form">
        <Input
          type="search"
          name="q"
          defaultValue={defaultQuery}
          className="flex-1 basis-[320px]"
          placeholder="Например: Stoic, Picnic, заметки"
          aria-label="Простой текстовый поиск по каталогу"
        />
        <input type="hidden" name="limit" value={pageSize} />
        <Button type="submit">Найти</Button>
      </form>
    </section>
  );
}
