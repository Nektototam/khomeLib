import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { EntryCard, PageHero, PageSection, SectionHeader } from '@/components/ui/page-shell';
import { listContentItems } from '@/lib/api/content-items';
import { ApiError } from '@/lib/api/client';
import { formatStorageUnitCount } from '@/lib/formatters/count-phrases';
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
    title: 'Общий каталог',
    description:
      'Когда вы уже знаете, что ищете: название, автора, серию, жанр, ISBN, переводчика или знакомую тему.',
    href: '/catalog',
    action: 'Открыть общий каталог',
  },
  {
    title: 'Поиск по моей библиотеке',
    description:
      'Когда книга уже попала в вашу личную библиотеку, ищите по её содержимому отдельно от общего каталога.',
    href: '/me/search',
    action: 'Открыть личный поиск',
  },
  {
    title: 'Рабочий режим каталога',
    description:
      'Когда нужно не просто искать, а внимательно просматривать и сравнивать выдачу в отдельном рабочем экране.',
    href: buildCatalogHref(
      {
        q: '',
        author: '',
        series: '',
        genre: '',
        publicationYear: '',
        limit: 20,
        offset: 0,
        contentType: '',
        language: '',
        mediaFormat: '',
        hasText: '',
        metadataQuality: '',
        viewMode: 'compact',
        previewMode: 'off',
        groupingMode: 'auto',
        selected: '',
      },
      { q: 'антиутопия про контроль и страх', offset: 0, selected: null },
    ),
    action: 'Открыть рабочий режим',
  },
  {
    title: 'Ликей',
    description:
      'Когда нужно не просто найти книгу, а понять трудное место, удержать нить книги и увидеть будущую линию работы с автором.',
    href: '/lyceum',
    action: 'Открыть Ликей',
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
      <PageHero
        kicker="домашняя библиотека"
        title="Домашняя библиотека без бесконечной ленты"
        summary="Главная помогает выбрать, что делать дальше: открыть общий каталог, искать по своей библиотеке или вернуться к своим книгам."
        features={
          <ul className="hero-feature-points" aria-label="Что можно сделать на главной">
            <li className="hero-feature-point">Открыть общий каталог</li>
            <li className="hero-feature-point">Искать по своей библиотеке</li>
            <li className="hero-feature-point">Вернуться к тому, что уже читаете</li>
          </ul>
        }
        actions={
          currentUser ? (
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
          )
        }
        aside={
          <>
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
                        author: '',
                        series: '',
                        genre: '',
                        publicationYear: '',
                        limit: 20,
                        offset: 0,
                        contentType: '',
                        language: '',
                        mediaFormat: '',
                        hasText: '',
                        metadataQuality: '',
                        viewMode: 'compact',
                        previewMode: 'off',
                        groupingMode: 'auto',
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
              <span>
                {typeof totalRecords === 'number'
                  ? formatStorageUnitCount(totalRecords, 'library')
                  : 'Каталог готов'}
              </span>
              <span>Каталог и личный поиск теперь разведены по разным режимам</span>
            </div>
          </>
        }
      />

      <PageSection>
        <SectionHeader
          kicker="сценарии"
          title="Три нормальных способа войти в большой корпус"
          summary="Для огромной библиотеки главная должна помогать выбрать сценарий, а не притворяться каталогом. Поэтому отсюда можно перейти в общий каталог, личный поиск, рабочий режим каталога и в Ликей как слой понимания текста."
          meta={
            <>
              <span>
                {typeof totalRecords === 'number'
                  ? formatStorageUnitCount(totalRecords)
                  : 'локальный индекс'}
              </span>
              <span>общий каталог</span>
              <span>личный поиск и чтение</span>
              <span>ликей и понимание</span>
            </>
          }
        />

        <div className="hub-entry-grid">
          {discoveryRoutes.map((route) => (
            <EntryCard
              key={route.title}
              kicker="раздел"
              title={route.title}
              summary={route.description}
              actions={
                <Button asChild variant="secondary">
                  <Link href={route.href}>{route.action}</Link>
                </Button>
              }
            />
          ))}
        </div>
      </PageSection>

      <PageSection>
        <SectionHeader
          kicker="личное чтение"
          title="Личная библиотека — отдельный слой"
          summary="Регистрация и вход добавляют приватный контекст чтения: можно вернуться к последним открытым книгам, хранить личные копии и запускать полнотекстовый поиск только по своей библиотеке."
          meta={
            <>
              <span>вход в аккаунт</span>
              <span>продолжить чтение</span>
              <span>поиск по своей библиотеке</span>
            </>
          }
        />

        <div className="hub-actions-row">
          {currentUser ? (
            <>
              <Button asChild>
                <Link href="/me">Открыть личный контекст</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/me/search">Открыть личный поиск</Link>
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
      </PageSection>

      <PageSection>
        <SectionHeader
          kicker="каталог"
          title="Каталог теперь живёт отдельно"
          summary="Каталог больше не смешан со стартовым экраном: там можно фильтровать, сравнивать результаты и открывать боковую панель, когда нужно посмотреть материал подробнее."
          meta={
            <>
              <span>отдельный экран каталога</span>
              <span>сравнение и быстрый просмотр</span>
              <span>операторская часть отдельно</span>
            </>
          }
        />

        <div className="hub-actions-row">
          <Button asChild>
            <Link href="/catalog">Открыть каталог</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={currentUser?.is_admin ? '/admin' : '/register'}>
              {currentUser?.is_admin
                ? 'Перейти в операторскую консоль'
                : 'Подготовить личный доступ'}
            </Link>
          </Button>
        </div>
      </PageSection>
    </div>
  );
}
