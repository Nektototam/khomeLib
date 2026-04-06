import { CatalogExplorerSidebar } from '@/components/catalog/catalog-explorer-sidebar';
import { CatalogHero } from '@/components/catalog/catalog-hero';
import { CatalogPreviewPane } from '@/components/catalog/catalog-preview-pane';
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
  const isPreviewSplit = currentParams.previewMode === 'split';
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
        <section className="panel panel-content stack semantic-panel" aria-busy="true">
          <div className="section-heading">
            <div className="stack compact-gap section-heading-copy semantic-header">
              <span className="kicker">каталог</span>
              <h2 className="detail-title">Уточняем поиск</h2>
              <p className="card-summary semantic-summary">
                Сначала показываем основную выдачу, а дополнительные подсказки подтягиваются следом
                и не мешают работе с каталогом.
              </p>
            </div>
          </div>
        </section>
      ) : null}
        {includeExplorer ? (
          <>
            <section
              className={isPreviewSplit ? 'explorer-layout explorer-layout-with-preview' : 'explorer-layout'}
              aria-label="Каталог"
              aria-busy="true"
            >
              <CatalogExplorerSidebar
                currentParams={currentParams}
                facets={emptyFacets}
                isLoading
              />

              <section className="panel panel-content stack explorer-results">
                <div className="section-heading">
                  <div className="stack compact-gap section-heading-copy">
                    <span className="kicker">выдача</span>
                    <h2 className="detail-title">Загружаем каталог</h2>
                    <p className="card-summary section-summary-text">
                      Страница уже готова: скоро появятся основной выбор, уточнения и список найденных материалов.
                    </p>
                  </div>
                  <div className="section-heading-meta">
                    <span>загружаем выдачу</span>
                    <span>выбор и уточнения</span>
                  </div>
                </div>

                <section className="panel panel-content stack state-card">
                  <span className="kicker">каталог</span>
                  <h3 className="state-title">Получаем первую страницу каталога</h3>
                  <p className="muted state-description">
                    Панель выбора уже видна; список и уточнения появятся сразу после загрузки данных.
                  </p>
                </section>
              </section>

              {isPreviewSplit ? (
                <div className="explorer-preview-docked">
                  <CatalogPreviewPane selectedItem={null} detail={null} textStatus={null} />
                </div>
              ) : null}
            </section>

            <nav className="panel panel-content pagination" aria-label="Пагинация каталога" aria-busy="true">
              <span className="pagination-status">Пагинация появится вместе с первой страницей выдачи</span>
            </nav>
          </>
        ) : null}
    </div>
  );
}