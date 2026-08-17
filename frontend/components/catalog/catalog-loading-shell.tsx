import { CatalogExplorerSidebar } from '@/components/catalog/catalog-explorer-sidebar';
import { CatalogHero } from '@/components/catalog/catalog-hero';
import { CatalogWorkspace } from '@/components/catalog/catalog-workspace';
import { Card } from '@/components/ui/card';
import { PageSection, SectionHeader, StackCard } from '@/components/ui/page-shell';
import type { CatalogSearchParams } from '@/lib/formatters/catalog-query';

type CatalogLoadingShellProps = {
  currentParams: CatalogSearchParams;
  showSemanticHint?: boolean;
  includeHero?: boolean;
  includeExplorer?: boolean;
};

export function CatalogLoadingShell({
  currentParams,
  showSemanticHint = false,
  includeHero = true,
  includeExplorer = true,
}: CatalogLoadingShellProps) {
  const emptyFacets = {
    authors: [],
    series: [],
    genres: [],
    years: [],
    languages: [],
    formats: [],
  };

  return (
    <div className="stack">
      {includeHero ? <CatalogHero currentParams={currentParams} /> : null}

      {showSemanticHint ? (
        <PageSection className="semantic-panel" aria-busy="true">
          <SectionHeader
            kicker="каталог"
            title="Уточняем поиск"
            summary="Сначала показываем основную выдачу, а дополнительные подсказки подтягиваются следом и не мешают работе с каталогом."
            copyClassName="semantic-header"
            summaryClassName="semantic-summary"
          />
        </PageSection>
      ) : null}
      {includeExplorer ? (
        <>
          <CatalogWorkspace busy>
            <CatalogExplorerSidebar currentParams={currentParams} facets={emptyFacets} isLoading />

            <PageSection className="catalog-results">
              <SectionHeader
                kicker="выдача"
                title="Загружаем каталог"
                summary="Страница уже готова: скоро появятся основной выбор, уточнения и список найденных материалов."
                meta={
                  <>
                    <span>загружаем выдачу</span>
                    <span>выбор и уточнения</span>
                  </>
                }
              />

              <StackCard as="section" cardClassName="gap-3 py-[30px]">
                <span className="kicker">каталог</span>
                <h3 className="text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-tight">
                  Получаем первую страницу каталога
                </h3>
                <p className="max-w-[60ch] text-muted leading-relaxed">
                  Панель выбора уже видна; список и уточнения появятся сразу после загрузки данных.
                </p>
              </StackCard>
            </PageSection>
          </CatalogWorkspace>

          <Card asChild className="pagination p-6">
            <nav aria-label="Пагинация каталога" aria-busy="true">
              <span className="pagination-status">
                Пагинация появится вместе с первой страницей выдачи
              </span>
            </nav>
          </Card>
        </>
      ) : null}
    </div>
  );
}
