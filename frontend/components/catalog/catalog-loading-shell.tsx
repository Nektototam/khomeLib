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
  return (
    <div className="stack">
      {includeHero ? <CatalogHero currentParams={currentParams} /> : null}

      {showSemanticHint ? (
        <section className="panel panel-content stack semantic-panel" aria-busy="true">
          <div className="section-heading">
            <div className="stack compact-gap section-heading-copy semantic-header">
              <span className="kicker">semantic assist</span>
              <h2 className="detail-title">Подбираем смысловые совпадения</h2>
              <p className="card-summary semantic-summary">
                Semantic preview догружается отдельно и не блокирует основной каталог.
              </p>
            </div>
          </div>
        </section>
      ) : null}
        {includeExplorer ? (
          <>
            <section className="explorer-layout" aria-label="Рабочий explorer каталога" aria-busy="true">
              <CatalogExplorerSidebar
                currentParams={currentParams}
                total={0}
                visibleItems={[]}
                selectedItemTitle={null}
                isLoading
              />

              <section className="panel panel-content stack explorer-results">
                <div className="section-heading">
                  <div className="stack compact-gap section-heading-copy">
                    <span className="kicker">catalog explorer</span>
                    <h2 className="detail-title">Загружаем рабочий каталог</h2>
                    <p className="card-summary section-summary-text">
                      Каркас страницы уже доступен: как только backend вернёт первую порцию данных,
                      список и preview подставятся без полной перерисовки.
                    </p>
                  </div>
                  <div className="section-heading-meta">
                    <span>ожидаем список</span>
                    <span>selection + preview</span>
                  </div>
                </div>

                <section className="panel panel-content stack state-card">
                  <span className="kicker">loading</span>
                  <h3 className="state-title">Получаем первую страницу каталога</h3>
                  <p className="muted state-description">
                    Фильтры уже доступны; таблица появится сразу после ответа backend API.
                  </p>
                </section>
              </section>

              <CatalogPreviewPane selectedItem={null} detail={null} textStatus={null} />
            </section>

            <nav className="panel panel-content pagination" aria-label="Пагинация каталога" aria-busy="true">
              <span className="pagination-status">Пагинация появится вместе с первой страницей выдачи</span>
            </nav>
          </>
        ) : null}
    </div>
  );
}