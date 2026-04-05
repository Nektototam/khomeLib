import Link from 'next/link';

import type { ContentItemCardDto } from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  buildCatalogHref,
  getActiveCatalogFilters,
  getPageNumber,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type CatalogExplorerSidebarProps = {
  currentParams: CatalogSearchParams;
  total: number;
  visibleItems: ContentItemCardDto[];
  selectedItemTitle?: string | null;
  isLoading?: boolean;
};

function summarizeFreeText(values: Array<string | null | undefined>): Array<{ value: string; label: string; count: number }> {
  const counts = new Map<string, { value: string; label: string; count: number }>();

  for (const value of values) {
    const normalized = value?.trim().toLowerCase();
    if (!normalized) {
      continue;
    }

    const current = counts.get(normalized);
    counts.set(normalized, {
      value: normalized,
      label: normalized.toUpperCase(),
      count: (current?.count ?? 0) + 1,
    });
  }

  return [...counts.values()].sort((left, right) => right.count - left.count).slice(0, 4);
}

function summarizeType(values: ContentItemCardDto[]): Array<{ value: 'book' | 'document'; label: string; count: number }> {
  const counts = new Map<'book' | 'document', number>();

  for (const item of values) {
    counts.set(item.content_type, (counts.get(item.content_type) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([value, count]) => ({
      value,
      label: value === 'book' ? 'Книга' : 'Документ',
      count,
    }));
}

function summarizeAuthors(values: ContentItemCardDto[]): Array<{ value: string; label: string; count: number }> {
  const counts = new Map<string, { value: string; label: string; count: number }>();

  for (const item of values) {
    const contributors = item.contributors ?? [];
    const authors = contributors.filter((contributor) => contributor.role === 'author');
    const visibleContributors = authors.length > 0 ? authors : contributors;

    for (const contributor of visibleContributors) {
      const normalized = contributor.display_name.trim().toLowerCase();
      if (!normalized) {
        continue;
      }

      const current = counts.get(normalized);
      counts.set(normalized, {
        value: normalized,
        label: contributor.display_name,
        count: (current?.count ?? 0) + 1,
      });
    }
  }

  return [...counts.values()].sort((left, right) => right.count - left.count).slice(0, 6);
}

export function CatalogExplorerSidebar({
  currentParams,
  total,
  visibleItems,
  selectedItemTitle,
  isLoading = false,
}: CatalogExplorerSidebarProps) {
  const currentPage = getPageNumber(currentParams.offset, currentParams.limit);
  const activeFilters = getActiveCatalogFilters(currentParams);
  const typeSummary = summarizeType(visibleItems);
  const authorSummary = summarizeAuthors(visibleItems);
  const languageSummary = summarizeFreeText(visibleItems.map((item) => item.language ?? null));
  const formatSummary = summarizeFreeText(
    visibleItems.map((item) => item.primary_file?.media_format ?? null),
  );
  const hasAnyConstraints = Boolean(currentParams.q) || activeFilters.length > 0;
  const clearHref = buildCatalogHref(currentParams, {
    q: '',
    offset: 0,
    author: '',
    contentType: '',
    language: '',
    mediaFormat: '',
    hasText: '',
    metadataQuality: '',
    selected: null,
  });

  return (
    <aside className="panel panel-content explorer-sidebar stack">
      <div className="stack compact-gap">
        <span className="kicker">navigator</span>
        <h2 className="card-title explorer-section-title">Explorer</h2>
        <p className="card-summary">
          Рабочий режим каталога: слева контекст и срез корпуса, в центре выдача, справа preview выбранной записи.
        </p>
      </div>

      <div className="explorer-sidebar-block">
        <span className="detail-fact-label">Текущий режим</span>
        <strong>{currentParams.q ? `поиск: «${currentParams.q}»` : 'весь корпус без запроса'}</strong>
        {isLoading ? (
          <>
            <span className="muted">обновляем выдачу explorer…</span>
            <span className="muted">форма фильтров уже доступна, список появится ниже.</span>
          </>
        ) : (
          <>
            <span className="muted">{total} записей · страница {currentPage}</span>
            <span className="muted">в видимом окне {visibleItems.length} материалов</span>
            <span className="muted">{activeFilters.length > 0 ? `${activeFilters.length} активных фильтров` : 'фильтры пока не заданы'}</span>
          </>
        )}
      </div>

      <div className="explorer-sidebar-block">
        <span className="detail-fact-label">Выбранная запись</span>
        <strong>{selectedItemTitle ?? (isLoading ? 'Список ещё загружается' : 'Выберите материал из списка')}</strong>
      </div>

      <div className="stack compact-gap">
        <span className="detail-fact-label">Фильтры explorer</span>
        <form action="/catalog" method="get" className="explorer-filter-form">
          {currentParams.q ? <input type="hidden" name="q" value={currentParams.q} /> : null}
          <input type="hidden" name="limit" value={currentParams.limit} />

          <label className="form-field">
            <span>Автор</span>
            <Input name="author" defaultValue={currentParams.author} placeholder="Стругацкий, Le Guin" />
          </label>

          <label className="form-field">
            <span>Тип материала</span>
            <Select name="content_type" defaultValue={currentParams.contentType}>
              <option value="">Любой</option>
              <option value="book">Книга</option>
              <option value="document">Документ</option>
            </Select>
          </label>

          <label className="form-field">
            <span>Текстовый слой</span>
            <Select name="has_text" defaultValue={currentParams.hasText}>
              <option value="">Любой</option>
              <option value="true">Готов к чтению</option>
              <option value="false">Без текста</option>
            </Select>
          </label>

          <label className="form-field">
            <span>Качество метаданных</span>
            <Select name="metadata_quality" defaultValue={currentParams.metadataQuality}>
              <option value="">Любое</option>
              <option value="raw">raw</option>
              <option value="normalized">normalized</option>
              <option value="verified">verified</option>
            </Select>
          </label>

          <label className="form-field">
            <span>Язык</span>
            <Input name="language" defaultValue={currentParams.language} placeholder="ru, en, de" />
          </label>

          <label className="form-field">
            <span>Формат файла</span>
            <Input name="media_format" defaultValue={currentParams.mediaFormat} placeholder="fb2, epub, pdf" />
          </label>

          <div className="explorer-filter-actions">
            <Button type="submit">Применить</Button>
            <Button asChild variant="secondary">
              <Link href={clearHref}>Сбросить всё</Link>
            </Button>
          </div>
        </form>
      </div>

      {activeFilters.length > 0 ? (
        <div className="stack compact-gap">
          <span className="detail-fact-label">Активные фильтры</span>
          <div className="explorer-filter-pills" aria-label="Активные фильтры каталога">
            {activeFilters.map((filter) => (
              <span key={filter.key} className="explorer-filter-pill">
                {filter.label}: {filter.value}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="stack compact-gap">
        <span className="detail-fact-label">Быстрые действия</span>
        <div className="explorer-sidebar-actions">
          <Button asChild variant="secondary">
            <Link href="/">К hub</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={clearHref}>
              {hasAnyConstraints ? 'Очистить режим' : 'Сбросить поиск'}
            </Link>
          </Button>
        </div>
      </div>

      <div className="stack compact-gap">
        <span className="detail-fact-label">Срез текущего окна</span>
        {isLoading ? (
          <article className="explorer-summary-card">
            <strong>Срез появится после загрузки</strong>
            <p className="card-summary">
              Как только backend вернёт окно выдачи, здесь появятся быстрые facet-ссылки по типам, языкам и форматам.
            </p>
          </article>
        ) : (
          <div className="explorer-summary-list">
            <article className="explorer-summary-card">
              <strong>Типы</strong>
              <ul>
                {typeSummary.map((entry) => (
                  <li key={entry.value}>
                    <Link
                      href={buildCatalogHref(currentParams, {
                        contentType: entry.value,
                        offset: 0,
                        selected: null,
                      })}
                      className={[
                        'explorer-facet-link',
                        currentParams.contentType === entry.value ? 'explorer-facet-link-active' : '',
                      ].join(' ').trim()}
                      aria-current={currentParams.contentType === entry.value ? 'true' : undefined}
                    >
                      {entry.label} · {entry.count}
                    </Link>
                  </li>
                ))}
              </ul>
            </article>
            <article className="explorer-summary-card">
              <strong>Авторы</strong>
              <ul>
                {authorSummary.length > 0
                  ? authorSummary.map((entry) => (
                      <li key={entry.value}>
                        <Link
                          href={buildCatalogHref(currentParams, {
                            author: entry.label,
                            offset: 0,
                            selected: null,
                          })}
                          className={[
                            'explorer-facet-link',
                            currentParams.author.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                          ].join(' ').trim()}
                          aria-current={currentParams.author.trim().toLowerCase() === entry.value ? 'true' : undefined}
                        >
                          {entry.label} · {entry.count}
                        </Link>
                      </li>
                    ))
                  : <li>Нет данных</li>}
              </ul>
            </article>
            <article className="explorer-summary-card">
              <strong>Языки</strong>
              <ul>
                {languageSummary.length > 0
                  ? languageSummary.map((entry) => (
                      <li key={entry.value}>
                        <Link
                          href={buildCatalogHref(currentParams, {
                            language: entry.value,
                            offset: 0,
                            selected: null,
                          })}
                          className={[
                            'explorer-facet-link',
                            currentParams.language.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                          ].join(' ').trim()}
                          aria-current={currentParams.language.trim().toLowerCase() === entry.value ? 'true' : undefined}
                        >
                          {entry.label} · {entry.count}
                        </Link>
                      </li>
                    ))
                  : <li>Нет данных</li>}
              </ul>
            </article>
            <article className="explorer-summary-card">
              <strong>Форматы</strong>
              <ul>
                {formatSummary.length > 0
                  ? formatSummary.map((entry) => (
                      <li key={entry.value}>
                        <Link
                          href={buildCatalogHref(currentParams, {
                            mediaFormat: entry.value,
                            offset: 0,
                            selected: null,
                          })}
                          className={[
                            'explorer-facet-link',
                            currentParams.mediaFormat.trim().toLowerCase() === entry.value ? 'explorer-facet-link-active' : '',
                          ].join(' ').trim()}
                          aria-current={currentParams.mediaFormat.trim().toLowerCase() === entry.value ? 'true' : undefined}
                        >
                          {entry.label} · {entry.count}
                        </Link>
                      </li>
                    ))
                  : <li>Нет данных</li>}
              </ul>
            </article>
          </div>
        )}
      </div>
    </aside>
  );
}
