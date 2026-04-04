import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { listContentItems } from '@/lib/api/content-items';
import { ApiError } from '@/lib/api/client';
import { buildCatalogHref } from '@/lib/formatters/catalog-query';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

const hubQuickQueries = [
  'Пикник на обочине',
  'мрачная короткая фантастика',
  'Stoicism',
  'PDF manuals',
];

const discoveryRoutes = [
  {
    title: 'Точный поиск',
    description:
      'Когда вы уже знаете, что ищете: название, фамилия автора, формат файла или фрагмент известной темы.',
    href: '/catalog',
    action: 'Открыть рабочий каталог',
  },
  {
    title: 'Смысловой вход',
    description:
      'Формулируйте запрос как идею или настроение, а semantic-слой поможет вытащить смысловые совпадения.',
    href: buildCatalogHref(
      {
        q: '',
        limit: 20,
        offset: 0,
        contentType: '',
        language: '',
        mediaFormat: '',
        hasText: '',
        metadataQuality: '',
        selected: '',
      },
      { q: 'антиутопия про контроль и страх', offset: 0, selected: null },
    ),
    action: 'Попробовать semantic маршрут',
  },
  {
    title: 'Исследование корпуса',
    description:
      'Переходите в отдельный каталоговый маршрут и работайте с корпусом как с инструментом, а не бесконечной лентой.',
    href: '/catalog',
    action: 'Перейти в explorer',
  },
];

export default async function HomePage() {
  let totalRecords: number | null = null;
  let currentUser = null;

  try {
    currentUser = await getCurrentSessionUser();
  } catch {
    currentUser = null;
  }

  try {
    const response = await listContentItems({ limit: 1, offset: 0 });
    totalRecords = response.total;
  } catch (error) {
    if (error instanceof ApiError) {
      return <ErrorState title="Главная временно недоступна" description={error.message} />;
    }

  }

  return (
    <div className="stack hub-shell">
      <section className="panel panel-content hero-panel hub-panel">
        <div className="hero-grid hub-grid">
          <div className="stack hero-copy hub-copy">
            <span className="kicker">library hub</span>
            <h1 className="hero-title hub-title">Домашняя библиотека без бесконечной ленты</h1>
            <p className="hero-summary">
              Главная теперь служит точкой входа: отсюда удобно запускать точный поиск, semantic-маршруты
              и переходить в отдельный рабочий каталог, не пролистывая случайную выдачу на старте.
            </p>

            <div className="hero-feature-list" aria-label="Режимы входа в библиотеку">
              <span className="hero-feature-pill">Hub вместо стартовой ленты</span>
              <span className="hero-feature-pill">Отдельный рабочий каталог</span>
              <span className="hero-feature-pill">Semantic-вход по идее запроса</span>
              <span className="hero-feature-pill">Личный читательский контекст</span>
            </div>

            <div className="hub-actions-row">
              {currentUser ? (
                <>
                  <Button asChild>
                    <Link href="/me">Моё чтение</Link>
                  </Button>
                  {currentUser.is_admin ? (
                    <Button asChild variant="secondary">
                      <Link href="/admin">Операторская консоль</Link>
                    </Button>
                  ) : null}
                </>
              ) : (
                <>
                  <Button asChild>
                    <Link href="/register">Создать аккаунт</Link>
                  </Button>
                  <Button asChild variant="secondary">
                    <Link href="/login">Войти</Link>
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="hero-search-card hub-search-card">
            <form action="/catalog" method="get" className="stack hero-search-form">
              <label className="hero-search-label" htmlFor="home-catalog-query">
                С чего начнём?
              </label>
              <div className="hero-search-row">
                <Input
                  id="home-catalog-query"
                  type="search"
                  name="q"
                  className="hero-search-input flex-1 basis-[320px]"
                  placeholder="Например: Strugatsky, stoicism, PDF manuals, тревожная антиутопия"
                  aria-label="Поиск по домашней библиотеке"
                />
                <input type="hidden" name="limit" value="20" />
                <Button type="submit" size="lg" className="hero-search-button">
                  Перейти к результатам
                </Button>
              </div>
            </form>

            <div className="stack compact-gap">
              <span className="hero-suggestions-label">Быстрые входы</span>
              <div className="hero-suggestions">
                {hubQuickQueries.map((query) => (
                  <Link
                    key={query}
                    href={buildCatalogHref(
                      {
                        q: '',
                        limit: 20,
                        offset: 0,
                        contentType: '',
                        language: '',
                        mediaFormat: '',
                        hasText: '',
                        metadataQuality: '',
                        selected: '',
                      },
                      { q: query, offset: 0, selected: null },
                    )}
                    className="hero-suggestion-chip"
                  >
                    {query}
                  </Link>
                ))}
              </div>
            </div>

            <div className="hero-meta-list">
              <span>{typeof totalRecords === 'number' ? `${totalRecords} записей в корпусе` : 'Каталог доступен локально'}</span>
              <span>Главная показывает маршруты, а не случайный срез каталога</span>
            </div>
          </div>
        </div>
      </section>

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">entry points</span>
            <h2 className="detail-title">Три нормальных способа войти в большой корпус</h2>
            <p className="card-summary section-summary-text">
              Для огромной библиотеки главная должна помогать выбрать сценарий, а не притворяться каталогом.
              Поэтому стартовый экран теперь направляет в точный поиск, semantic-вход и отдельный explorer.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>{typeof totalRecords === 'number' ? `${totalRecords} записей` : 'локальный индекс'}</span>
            <span>hybrid mode B</span>
            <span>hub + explorer + semantic + personal</span>
          </div>
        </div>

        <div className="hub-entry-grid">
          {discoveryRoutes.map((route) => (
            <article key={route.title} className="panel hub-entry-card stack">
              <span className="kicker">route</span>
              <h3 className="hub-entry-title">{route.title}</h3>
              <p className="card-summary">{route.description}</p>
              <div className="hub-entry-actions">
                <Button asChild variant="secondary">
                  <Link href={route.href}>{route.action}</Link>
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">personalization</span>
            <h2 className="detail-title">Личный слой теперь тоже часть маршрута</h2>
            <p className="card-summary section-summary-text">
              Регистрация и вход добавляют приватный контекст чтения: можно вернуться к последним открытым книгам, а для admin-пользователей — быстро прыгнуть в operator shell.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>auth + sessions</span>
            <span>continue reading</span>
            <span>per-user history</span>
          </div>
        </div>

        <div className="hub-actions-row">
          {currentUser ? (
            <>
              <Button asChild>
                <Link href="/me">Открыть личный контекст</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/catalog">Выбрать следующую книгу</Link>
              </Button>
            </>
          ) : (
            <>
              <Button asChild>
                <Link href="/register">Начать с регистрации</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/login">У меня уже есть аккаунт</Link>
              </Button>
            </>
          )}
        </div>
      </section>

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">next step</span>
            <h2 className="detail-title">Каталог теперь живёт отдельно</h2>
            <p className="card-summary section-summary-text">
              Следующий шаг — развивать `/catalog` в полноценный split-pane explorer: с левой навигацией,
              центральной выдачей и preview-панелью справа. Сейчас мы уже отделили рабочую выдачу от стартового экрана.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>маршрут `/catalog`</span>
            <span>готов для дальнейшего explorer UX</span>
            <span>оператор остаётся отдельно</span>
          </div>
        </div>

        <div className="hub-actions-row">
          <Button asChild>
            <Link href="/catalog">Открыть каталог</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={currentUser?.is_admin ? '/admin' : '/register'}>
              {currentUser?.is_admin ? 'Перейти в операторскую консоль' : 'Подготовить личный доступ'}
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}