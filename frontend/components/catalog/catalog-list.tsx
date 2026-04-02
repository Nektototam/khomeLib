import type { ContentItemCardDto } from '@/lib/types/content-items';

import { CatalogCard } from '@/components/catalog/catalog-card';

type CatalogListProps = {
  items: ContentItemCardDto[];
};

export function CatalogList({ items }: CatalogListProps) {
  return (
    <section className="grid cards">
      {items.map((item) => (
        <CatalogCard key={item.id} item={item} />
      ))}
    </section>
  );
}
