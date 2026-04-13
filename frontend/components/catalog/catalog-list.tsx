'use client';

import { useMemo, useState } from 'react';

import { CatalogLanguageGroups } from '@/components/catalog/catalog-list-sections';

import { Button } from '@/components/ui/button';
import { buildCatalogReturnHref } from '@/lib/formatters/catalog-navigation';
import type { CatalogSearchParams } from '@/lib/formatters/catalog-query';
import type { ContentItemCardDto } from '@/lib/types/content-items';
import { buildLanguageGroups } from '@/components/catalog/catalog-list-grouping';

type CatalogListProps = {
  items: ContentItemCardDto[];
  currentParams: CatalogSearchParams;
};

export function CatalogList({ items, currentParams }: Readonly<CatalogListProps>) {
  const isComfortableView = currentParams.viewMode === 'comfortable';
  const showAuthors = currentParams.author.trim().length === 0;
  const languageGroups = useMemo(() => buildLanguageGroups(items), [items]);
  const catalogReturnHref = useMemo(() => buildCatalogReturnHref(currentParams), [currentParams]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedWorkGroupKeys, setExpandedWorkGroupKeys] = useState<string[]>([]);

  function toggleItemSelection(itemId: string, checked: boolean) {
    setSelectedIds((currentIds) => {
      if (checked) {
        return currentIds.includes(itemId) ? currentIds : [...currentIds, itemId];
      }

      return currentIds.filter((currentId) => currentId !== itemId);
    });
  }

  function toggleWorkGroup(workGroupKey: string) {
    setExpandedWorkGroupKeys((currentKeys) =>
      currentKeys.includes(workGroupKey)
        ? currentKeys.filter((key) => key !== workGroupKey)
        : [...currentKeys, workGroupKey],
    );
  }

  return (
    <section className="catalog-list" aria-label="Список материалов каталога">
      <div
        className="catalog-selection-toolbar"
        role="toolbar"
        aria-label="Выбор книг для групповых операций"
      >
        <span className="catalog-selection-toolbar-summary" aria-live="polite">
          {selectedIds.length > 0
            ? `Выбрано ${selectedIds.length}`
            : 'Отмечайте книги для групповых операций'}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={selectedIds.length === 0}
          onClick={() => {
            setSelectedIds([]);
          }}
        >
          Снять выбор
        </Button>
      </div>

      <CatalogLanguageGroups
        catalogReturnHref={catalogReturnHref}
        languageGroups={languageGroups}
        showAuthors={showAuthors}
        isComfortableView={isComfortableView}
        selectedIds={selectedIds}
        expandedWorkGroupKeys={expandedWorkGroupKeys}
        toggleItemSelection={toggleItemSelection}
        toggleWorkGroup={toggleWorkGroup}
      />
    </section>
  );
}
