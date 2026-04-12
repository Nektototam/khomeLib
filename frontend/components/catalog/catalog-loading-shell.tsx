import { CatalogExplorerSidebar } from '@/components/catalog/catalog-explorer-sidebar';
import { CatalogHero } from '@/components/catalog/catalog-hero';
import { Card } from '@/components/ui/card';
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
        <Card asChild className="stack semantic-panel p-6">
          <section aria-busy="true">
            <div className="section-heading">
              <div className="stack compact-gap section-heading-copy semantic-header">
                <span className="kicker">каталог</span>
                <h2 className="detail-title">Уточняем поиск</h2>
                <p className="card-summary semantic-summary">
                  Сначала показываем основную выдачу, а дополнительные подсказки подтягиваются
                  следом и не мешают работе с каталогом.
                </p>
              </div>
            </div>
          </section>
        </Card>
      ) : null}
      {includeExplorer ? (
        <>
          <section className="explorer-layout" aria-label="Каталог" aria-busy="true">
            <CatalogExplorerSidebar currentParams={currentParams} facets={emptyFacets} isLoading />

            <Card asChild className="stack explorer-results p-6">
              <section>
                <div className="section-heading">
                  <div className="stack compact-gap section-heading-copy">
                    <span className="kicker">выдача</span>
                    <h2 className="detail-title">Загружаем каталог</h2>
                    <p className="card-summary section-summary-text">
                      Страница уже готова: скоро появятся основной выбор, уточнения и список
                      найденных материалов.
                    </p>
                  </div>
                  <div className="section-heading-meta">
                    <span>загружаем выдачу</span>
                    <span>выбор и уточнения</span>
                  </div>
                </div>

                <Card asChild className="grid gap-3 p-6 py-[30px]">
                  <section>
                    <span className="kicker">каталог</span>
                    <h3 className="text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-tight">
                      Получаем первую страницу каталога
                    </h3>
                    <p className="max-w-[60ch] text-muted leading-relaxed">
                      Панель выбора уже видна; список и уточнения появятся сразу после загрузки
                      данных.
                    </p>
                  </section>
                </Card>
              </section>
            </Card>
          </section>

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
