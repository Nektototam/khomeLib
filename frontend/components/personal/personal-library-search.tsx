import Link from 'next/link';

import type { PersonalFullTextSearchResponse } from '@/lib/types/personalization';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type PersonalLibrarySearchProps = {
  query: string;
  result: PersonalFullTextSearchResponse | null;
};

export function PersonalLibrarySearch({ query, result }: PersonalLibrarySearchProps) {
  const hasQuery = query.trim().length > 0;

  return (
    <Card asChild className="stack p-6">
      <section>
        <span className="kicker">personal full-text</span>
        <h1 className="detail-title">Полнотекстовый поиск в личной библиотеке</h1>
        <p className="muted">
          Этот экран ищет только внутри ваших личных копий. Глобальный каталог по-прежнему ограничен
          bibliographic metadata.
        </p>

        <form action="/me/search" method="get" className="search-form">
          <Input
            type="search"
            name="q"
            defaultValue={query}
            className="flex-1 basis-[320px]"
            placeholder="Например: тихая дорога к Зоне"
            aria-label="Полнотекстовый поиск по личной библиотеке"
          />
          <Button type="submit">Искать</Button>
        </form>

        {!hasQuery ? (
          <div className="stack compact-gap">
            <p className="muted">
              Сначала добавьте или откройте книгу, чтобы она попала в личную библиотеку. После этого
              здесь появится полнотекстовый поиск по её содержимому.
            </p>
            <div>
              <Button asChild variant="secondary">
                <Link href="/catalog">Перейти в каталог</Link>
              </Button>
            </div>
          </div>
        ) : null}

        {hasQuery && result ? (
          <div className="stack compact-gap">
            <div className="section-heading-meta">
              <span>{result.total} совпадений</span>
              <span>{result.search_scope}</span>
            </div>

            {result.items.length === 0 ? (
              <p className="muted">
                По запросу «{query}» в вашей личной библиотеке ничего не найдено. Возможно, книга
                ещё не добавлена или копия устарела.
              </p>
            ) : (
              <div className="grid cards">
                {result.items.map((item) => (
                  <Card
                    asChild
                    key={`${item.content_item_id}:${item.match_count}`}
                    className="stack p-6"
                  >
                    <article>
                      <div className="meta-list">
                        <span>
                          {item.availability_status === 'stale' ? 'устаревшая копия' : 'готово'}
                        </span>
                        <span>{item.match_count} совпадений</span>
                      </div>
                      <h2 className="card-title">{item.content_item_title}</h2>
                      <p className="card-summary">{item.snippet}</p>
                      <div className="detail-actions">
                        <Button asChild variant="secondary">
                          <Link href={`/items/${item.content_item_id}`}>Карточка</Link>
                        </Button>
                        <Button asChild>
                          <Link href={`/items/${item.content_item_id}/read`}>Читать</Link>
                        </Button>
                      </div>
                    </article>
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </section>
    </Card>
  );
}
