'use client';

import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { InfoTip } from '@/components/ui/info-tip';
import {
  buildEditionFacts,
  buildEditionInfoContent,
  buildItemFacts,
  buildVariantSelectionLabel,
  buildWorkGroupFacts,
  formatEditionCount,
  formatItemCount,
  formatSeriesPosition,
  formatVariantCount,
  type CatalogEditionGroup,
  type CatalogLanguageGroup,
  type CatalogSeriesGroup,
  type CatalogWorkGroup,
} from '@/components/catalog/catalog-list-grouping';
import { buildContentItemHref } from '@/lib/formatters/catalog-navigation';
import { cn } from '@/lib/utils';

type SelectionState = {
  catalogReturnHref: string;
  expandedWorkGroupKeys: string[];
  isComfortableView: boolean;
  selectedIds: string[];
  showAuthors: boolean;
  toggleItemSelection: (itemId: string, checked: boolean) => void;
  toggleWorkGroup: (workGroupKey: string) => void;
};

function CatalogItemRow({
  catalogReturnHref,
  isComfortableView,
  isSelected,
  item,
  onToggleSelection,
  sequenceLabel,
  showAuthors,
}: Readonly<{
  catalogReturnHref: string;
  item: ContentItemCardDto;
  showAuthors: boolean;
  isComfortableView: boolean;
  isSelected: boolean;
  onToggleSelection: (itemId: string, checked: boolean) => void;
  sequenceLabel?: string | null;
}>) {
  const itemFacts = buildItemFacts(item, showAuthors);

  return (
    <article
      className={cn(
        'catalog-book-row',
        isComfortableView ? 'catalog-book-row-detailed' : 'catalog-book-row-compact',
        isSelected && 'catalog-book-row-selected',
      )}
    >
      <div className="catalog-book-checkbox-cell">
        <input
          type="checkbox"
          className="catalog-book-checkbox"
          aria-label={buildVariantSelectionLabel(item)}
          checked={isSelected}
          onChange={(event) => {
            onToggleSelection(item.id, event.currentTarget.checked);
          }}
        />
      </div>

      {sequenceLabel ? (
        <div className="catalog-book-sequence" aria-label={`Номер в серии: ${sequenceLabel}`}>
          {sequenceLabel}
        </div>
      ) : null}

      <div className="catalog-book-main">
        <div className="catalog-book-inline">
          <Link
            prefetch={false}
            href={buildContentItemHref(item.id, catalogReturnHref)}
            className="catalog-book-link"
          >
            {item.title}
          </Link>
          {itemFacts.map((fact) => (
            <span key={`${item.id}-${fact}`} className="catalog-book-meta-chip">
              {fact}
            </span>
          ))}
        </div>

        {isComfortableView ? (
          <p className="catalog-book-summary">
            {item.summary ?? 'Краткое описание пока не добавлено.'}
          </p>
        ) : null}
      </div>
    </article>
  );
}

function CatalogEditionSection({
  editionGroup,
  selectionState,
}: Readonly<{
  editionGroup: CatalogEditionGroup;
  selectionState: SelectionState;
}>) {
  return (
    <section key={editionGroup.key} className="catalog-edition-group">
      <header className="catalog-edition-header">
        <div className="catalog-edition-heading inline-with-info">
          <h5 className="catalog-edition-title">{editionGroup.title}</h5>
          <InfoTip
            label={`Подробнее об издании ${editionGroup.title}`}
            content={buildEditionInfoContent(editionGroup)}
          />
        </div>

        <div className="catalog-edition-meta">
          {buildEditionFacts(editionGroup).map((fact) => (
            <span key={`${editionGroup.key}-${fact.key}`} className="catalog-inline-pill" title={fact.hint}>
              {fact.label}
            </span>
          ))}
          <span className="catalog-group-count">{formatVariantCount(editionGroup.items.length)}</span>
        </div>
      </header>

      <div className="catalog-book-variant-list">
        {editionGroup.items.map((variantItem) => (
          <CatalogItemRow
            key={variantItem.id}
            catalogReturnHref={selectionState.catalogReturnHref}
            item={variantItem}
            showAuthors={selectionState.showAuthors}
            isComfortableView={selectionState.isComfortableView}
            isSelected={selectionState.selectedIds.includes(variantItem.id)}
            onToggleSelection={selectionState.toggleItemSelection}
          />
        ))}
      </div>
    </section>
  );
}

function CatalogWorkGroupSection({
  sequenceLabel,
  selectionState,
  workGroup,
}: Readonly<{
  workGroup: CatalogWorkGroup;
  sequenceLabel: string | null;
  selectionState: SelectionState;
}>) {
  const representativeItem = workGroup.representativeItem;
  const workGroupFacts = buildWorkGroupFacts(workGroup, selectionState.showAuthors);
  const isExpanded = selectionState.expandedWorkGroupKeys.includes(workGroup.key);

  if (workGroup.items.length === 1) {
    return (
      <CatalogItemRow
        key={representativeItem.id}
        catalogReturnHref={selectionState.catalogReturnHref}
        item={representativeItem}
        showAuthors={selectionState.showAuthors}
        isComfortableView={selectionState.isComfortableView}
        isSelected={selectionState.selectedIds.includes(representativeItem.id)}
        onToggleSelection={selectionState.toggleItemSelection}
        sequenceLabel={sequenceLabel}
      />
    );
  }

  return (
    <section key={workGroup.key} className="catalog-work-group">
      <article
        className={cn(
          'catalog-book-row',
          'catalog-book-row-grouped',
          selectionState.isComfortableView ? 'catalog-book-row-detailed' : 'catalog-book-row-compact',
        )}
      >
        <div className="catalog-book-checkbox-cell">
          <span className="catalog-book-group-marker" aria-hidden="true">
            ≈
          </span>
        </div>

        {sequenceLabel ? (
          <div className="catalog-book-sequence" aria-label={`Номер в серии: ${sequenceLabel}`}>
            {sequenceLabel}
          </div>
        ) : null}

        <div className="catalog-book-main">
          <div className="catalog-book-inline">
            <Link
              prefetch={false}
              href={buildContentItemHref(representativeItem.id, selectionState.catalogReturnHref)}
              className="catalog-book-link"
            >
              {workGroup.canonicalTitle}
            </Link>
            {workGroupFacts.map((fact) => (
              <span key={`${workGroup.key}-${fact}`} className="catalog-book-meta-chip">
                {fact}
              </span>
            ))}
            <button
              type="button"
              className="catalog-book-variant-toggle"
              aria-expanded={isExpanded}
              onClick={() => {
                selectionState.toggleWorkGroup(workGroup.key);
              }}
            >
              {isExpanded
                ? 'Скрыть издания'
                : `${formatEditionCount(workGroup.editions.length)} · ${formatVariantCount(workGroup.items.length)}`}
            </button>
          </div>

          {selectionState.isComfortableView ? (
            <>
              <p className="catalog-book-summary">
                {representativeItem.summary ?? 'Краткое описание пока не добавлено.'}
              </p>
              <p className="catalog-book-variant-helper">
                Раскройте список, чтобы выбрать нужное издание, а затем конкретный файл или формат.
              </p>
            </>
          ) : null}
        </div>
      </article>

      {isExpanded ? (
        <div className="catalog-edition-group-list">
          {workGroup.editions.map((editionGroup) => (
            <CatalogEditionSection
              key={editionGroup.key}
              editionGroup={editionGroup}
              selectionState={selectionState}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function CatalogSeriesSection({
  selectionState,
  seriesGroup,
}: Readonly<{
  seriesGroup: CatalogSeriesGroup;
  selectionState: SelectionState;
}>) {
  return (
    <section key={seriesGroup.key} className="catalog-series-group">
      <header className="catalog-series-header">
        <div className="stack compact-gap">
          <div className="catalog-row-topline">
            <span className="kicker">{seriesGroup.isSeries ? 'серия' : 'вне серий'}</span>
            {seriesGroup.hasNumberedItems ? (
              <span className="catalog-inline-pill">по порядку</span>
            ) : null}
          </div>
          <h4 className="catalog-group-title">{seriesGroup.title}</h4>
        </div>
        <span className="catalog-group-count">{seriesGroup.itemsCount}</span>
      </header>

      <div className="catalog-book-list">
        {seriesGroup.workGroups.map((workGroup) => (
          <CatalogWorkGroupSection
            key={workGroup.key}
            workGroup={workGroup}
            sequenceLabel={
              seriesGroup.isSeries
                ? formatSeriesPosition(workGroup.representativeItem.series_position)
                : null
            }
            selectionState={selectionState}
          />
        ))}
      </div>
    </section>
  );
}

function CatalogLanguageSection({
  languageGroup,
  selectionState,
}: Readonly<{
  languageGroup: CatalogLanguageGroup;
  selectionState: SelectionState;
}>) {
  return (
    <section key={languageGroup.key} className="catalog-group catalog-language-group">
      <header className="catalog-group-header">
        <div className="stack compact-gap">
          <div className="catalog-row-topline">
            <span className="kicker">язык</span>
          </div>
          <h3 className="catalog-group-title">{languageGroup.title}</h3>
        </div>
        <span className="catalog-group-count">{formatItemCount(languageGroup.itemsCount)}</span>
      </header>

      <div className="catalog-series-group-list">
        {languageGroup.seriesGroups.map((seriesGroup) => (
          <CatalogSeriesSection
            key={seriesGroup.key}
            seriesGroup={seriesGroup}
            selectionState={selectionState}
          />
        ))}
      </div>
    </section>
  );
}

export function CatalogLanguageGroups({
  catalogReturnHref,
  expandedWorkGroupKeys,
  isComfortableView,
  languageGroups,
  selectedIds,
  showAuthors,
  toggleItemSelection,
  toggleWorkGroup,
}: Readonly<{
  catalogReturnHref: string;
  languageGroups: CatalogLanguageGroup[];
  showAuthors: boolean;
  isComfortableView: boolean;
  selectedIds: string[];
  expandedWorkGroupKeys: string[];
  toggleItemSelection: (itemId: string, checked: boolean) => void;
  toggleWorkGroup: (workGroupKey: string) => void;
}>) {
  const selectionState: SelectionState = {
    catalogReturnHref,
    expandedWorkGroupKeys,
    isComfortableView,
    selectedIds,
    showAuthors,
    toggleItemSelection,
    toggleWorkGroup,
  };

  return (
    <div className="catalog-group-list catalog-language-group-list">
      {languageGroups.map((languageGroup) => (
        <CatalogLanguageSection
          key={languageGroup.key}
          languageGroup={languageGroup}
          selectionState={selectionState}
        />
      ))}
    </div>
  );
}
