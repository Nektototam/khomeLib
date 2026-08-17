'use client';

import { useMemo, useState } from 'react';

import { CatalogLanguageGroups } from '@/components/catalog/catalog-list-sections';
import { buildLanguageGroups } from '@/components/catalog/catalog-list-grouping';
import { buildCatalogReturnHref } from '@/lib/formatters/catalog-navigation';
import type { CatalogSearchParams } from '@/lib/formatters/catalog-query';
import type { ContentItemCardDto } from '@/lib/types/content-items';

type CatalogListProps = {
  items: ContentItemCardDto[];
  currentParams: CatalogSearchParams;
};

export function CatalogList({ items, currentParams }: Readonly<CatalogListProps>) {
  const isComfortableView = currentParams.viewMode === 'comfortable';
  const showAuthors = currentParams.author.trim().length === 0;
  const languageGroups = useMemo(() => buildLanguageGroups(items), [items]);
  const catalogReturnHref = useMemo(() => buildCatalogReturnHref(currentParams), [currentParams]);
  const [expandedWorkGroupKeys, setExpandedWorkGroupKeys] = useState<string[]>([]);

  function toggleWorkGroup(workGroupKey: string) {
    setExpandedWorkGroupKeys((currentKeys) =>
      currentKeys.includes(workGroupKey)
        ? currentKeys.filter((key) => key !== workGroupKey)
        : [...currentKeys, workGroupKey],
    );
  }

  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <CatalogLanguageGroups
        catalogReturnHref={catalogReturnHref}
        languageGroups={languageGroups}
        showAuthors={showAuthors}
        isComfortableView={isComfortableView}
        expandedWorkGroupKeys={expandedWorkGroupKeys}
        toggleWorkGroup={toggleWorkGroup}
      />
    </section>
  );
}
