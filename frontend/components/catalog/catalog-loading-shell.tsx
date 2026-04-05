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
              <span className="kicker">catalog scope</span>
              <h2 className="detail-title">Подтверждаем границы поиска</h2>
              <p className="card-summary semantic-summary">
                Результаты каталога останутся metadata-only; поясняющий блок догружается отдельно
                и не блокирует рабочую выдачу.
              </p>
            </div>
          </div>
        </section>
      ) : null}
        {includeExplorer ? (
          <>
            <section
              className={isPreviewSplit ? 'explorer-layout explorer-layout-with-preview' : 'explorer-layout'}
              aria-label="Рабочий explorer каталога"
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
                    <span className="kicker">catalog explorer</span>
                    <h2 className="detail-title">Загружаем рабочий каталог</h2>
                    <p className="card-summary section-summary-text">
                      Каркас страницы уже доступен: как только backend вернёт первую порцию данных,
                      появятся основной выбор, уточнения по выборке и плотный список результатов.
                    </p>
                  </div>
                  <div className="section-heading-meta">
                    <span>ожидаем список</span>
                    <span>выбор + уточнения + результаты</span>
                  </div>
                </div>

                <section className="panel panel-content stack state-card">
                  <span className="kicker">loading</span>
                  <h3 className="state-title">Получаем первую страницу каталога</h3>
                  <p className="muted state-description">
                    Панель выбора уже видна; список и уточнения по выборке появятся сразу после ответа backend API.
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