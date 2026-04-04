import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  buildCatalogHref,
  type CatalogSearchParams,
} from '@/lib/formatters/catalog-query';

type CatalogHeroProps = {
  currentParams: CatalogSearchParams;
  total?: number;
};

const suggestedQueries = [
  'мрачная короткая фантастика',
  'Stoicism',
  'PDF документы',
  'Пикник на обочине',
];

export function CatalogHero({ currentParams, total }: CatalogHeroProps) {
  const hasQuery = currentParams.q.length > 0;
  const totalLabel = typeof total === 'number'
    ? `${total} ${hasQuery ? 'записей в выдаче' : 'записей в корпусе'}`
    : 'Каталог доступен локально';

  return (
    <section className="panel panel-content hero-panel">
      <div className="hero-grid">
        <div className="stack hero-copy">
          <span className="kicker">library search</span>
          <h1 className="hero-title">
            {hasQuery ? `Ищем по библиотеке: «${currentParams.q}»` : 'Найдите книгу, документ или тему'}
          </h1>
          <p className="hero-summary">
            Локальная библиотека с обычным каталогом, semantic-подсказками и удобным переходом к чтению.
            Ищите по названию, автору, формату или смыслу запроса.
          </p>

          <div className="hero-feature-list" aria-label="Ключевые возможности каталога">
            <span className="hero-feature-pill">Обычный каталог по метаданным</span>
            <span className="hero-feature-pill">Смысловые совпадения по тексту</span>
            <span className="hero-feature-pill">Переход к карточке и чтению</span>
          </div>
        </div>

        <div className="hero-search-card">
          <form action="/catalog" method="get" className="stack hero-search-form">
            <label className="hero-search-label" htmlFor="catalog-query">
              Что ищем?
            </label>
            <div className="hero-search-row">
              <Input
                id="catalog-query"
                type="search"
                name="q"
                defaultValue={currentParams.q}
                className="hero-search-input flex-1 basis-[320px]"
                placeholder="Например: философия стоиков, Roadside Picnic, PDF manuals"
                aria-label="Поиск по локальной библиотеке"
              />
              <input type="hidden" name="limit" value={currentParams.limit} />
              <Button type="submit" size="lg" className="hero-search-button">Найти</Button>
            </div>
          </form>

          <div className="stack compact-gap">
            <span className="hero-suggestions-label">Быстрый старт</span>
            <div className="hero-suggestions">
              {suggestedQueries.map((query) => (
                <Link
                  key={query}
                  href={buildCatalogHref(currentParams, {
                    q: query,
                    offset: 0,
                    contentType: '',
                    language: '',
                    mediaFormat: '',
                    hasText: '',
                    metadataQuality: '',
                    selected: null,
                  })}
                  className="hero-suggestion-chip"
                >
                  {query}
                </Link>
              ))}
            </div>
          </div>

          <div className="hero-meta-list">
            <span>{totalLabel}</span>
            <span>{hasQuery ? 'semantic preview подбирается автоматически' : 'поиск работает без логина'}</span>
          </div>
        </div>
      </div>
    </section>
  );
}