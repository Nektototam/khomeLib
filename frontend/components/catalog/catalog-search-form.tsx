type CatalogSearchFormProps = {
  defaultQuery: string;
  pageSize: number;
};

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function CatalogSearchForm({ defaultQuery, pageSize }: CatalogSearchFormProps) {
  return (
    <Card asChild className="stack p-6">
      <section>
        <span className="kicker">поиск</span>
        <p className="card-summary semantic-summary">
          Глобальный каталог ищет только по метаданным: название, авторы, серии, аннотации, жанры,
          ключевые слова и идентификаторы.
        </p>
        <form action="/" method="get" className="search-form">
          <Input
            type="search"
            name="q"
            defaultValue={defaultQuery}
            className="flex-1 basis-[320px]"
            placeholder="Например: Стругацкие, Stoic, ISBN, переводчик"
            aria-label="Поиск по метаданным каталога"
          />
          <input type="hidden" name="limit" value={pageSize} />
          <Button type="submit">Найти</Button>
        </form>
      </section>
    </Card>
  );
}
