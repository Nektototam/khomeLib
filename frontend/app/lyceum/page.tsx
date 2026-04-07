import Link from 'next/link';

import { LyceumWorkspace } from '@/components/lyceum/lyceum-workspace';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { parseLyceumContext } from '@/lib/lyceum';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

const lyceumScopes = [
  {
    title: 'Фрагмент',
    status: 'следующий шаг',
    description:
      'Разобрать одно трудное место, переформулировать аргумент проще и удержать ответ рядом с конкретной цитатой.',
  },
  {
    title: 'Книга',
    status: 'доступно сейчас',
    description:
      'Задать вопрос по текущей книге, удержать нить сюжета или тезиса и получить grounded-ответ без свободного полёта мысли.',
  },
  {
    title: 'Автор',
    status: 'следующая линия',
    description:
      'Сравнивать темы, лексику и повторяющиеся ходы внутри автора по тем книгам, которые реально есть в доступном корпусе.',
  },
  {
    title: 'Личная библиотека',
    status: 'контекст',
    description:
      'Собирать собственную линию чтения и study-context без превращения Ликея в расплывчатый чат по всему архиву.',
  },
];

const lyceumModes = [
  {
    title: 'Объяснить сложный фрагмент',
    summary:
      'Passage mode теперь стартует из reader: выделите трудное место в тексте и отправьте его в Ликей вместе с контекстом книги.',
    status: 'beta',
    href: '/catalog',
    action: 'Открыть книгу для чтения',
  },
  {
    title: 'Спросить о книге',
    summary:
      'Book mode работает через карточку материала и страницу Ликея: вопрос остаётся в масштабе одной книги и не расползается на весь архив.',
    status: 'beta',
    href: '/catalog',
    action: 'Открыть каталог книг',
  },
  {
    title: 'Спросить об авторе',
    summary:
      'Author mode станет первой крупной отличительной чертой Ликея: не вся библиотека сразу, а идеи и паттерны внутри доступного корпуса автора.',
    status: 'дальше',
    href: '/catalog',
    action: 'Подготовить автора в каталоге',
  },
];

const lyceumBoundaries = [
  'Ликей всегда должен показывать, в каком scope он отвечает: фрагмент, книга, автор или личный контекст.',
  'Ответы опираются на доступный корпус и могут честно сказать, что контекста недостаточно.',
  'Это не каталог и не общий whole-library чат: поиск помогает найти, чтение помогает читать, Ликей помогает понимать.',
];

type LyceumPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

export default async function LyceumPage({ searchParams }: Readonly<LyceumPageProps>) {
  const lyceumContext = parseLyceumContext((await searchParams) ?? {});
  const currentUser = await (async () => {
    try {
      return await getCurrentSessionUser();
    } catch {
      return null;
    }
  })();

  const personalContextHref = currentUser ? '/me/search' : '/login';
  const personalContextAction = currentUser ? 'Открыть личный поиск' : 'Войти и открыть личный поиск';

  return (
    <div className="stack hub-shell">
      <section className="panel panel-content hero-panel hub-panel">
        <div className="hero-grid hub-grid">
          <div className="stack hero-copy hub-copy">
            <span className="kicker">школа аристотеля</span>
            <h1 className="hero-title hub-title">Ликей</h1>
            <p className="hero-summary">
              Каталог помогает найти. Reader помогает читать. Ликей помогает понимать:
              разбирать трудное место, удерживать нить книги и собирать линию автора внутри доступного корпуса.
            </p>

            <ul className="hero-feature-points" aria-label="Что делает Ликей">
              <li className="hero-feature-point">Показывает понятный scope: фрагмент → книга → автор → личный контекст</li>
              <li className="hero-feature-point">Отвечает только по доступному тексту и не притворяется всезнайкой</li>
              <li className="hero-feature-point">Готовит место для будущих разборов, заметок и интеллектуального следа</li>
            </ul>

            <div className="hub-actions-row">
              <Button asChild>
                <Link href="/catalog">Выбрать книгу для разговора</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href={personalContextHref}>{personalContextAction}</Link>
              </Button>
            </div>
          </div>

          <div className="hero-search-card hub-search-card stack compact-gap">
            <div className="section-heading">
              <div className="stack compact-gap section-heading-copy">
                <span className="kicker">scope ladder</span>
                <h2 className="detail-title">Сначала понять, потом спрашивать</h2>
                <p className="card-summary section-summary-text">
                  Ликей не начинается с магического чата по всей библиотеке. Он двигается от малого к большому:
                  от фрагмента к книге, от книги к автору, и только потом к личной линии чтения.
                </p>
              </div>
            </div>

            <div className="hero-meta-list">
              <span>passage → book → author → personal library</span>
              <span>grounded AI вместо свободного философского дыма</span>
            </div>
          </div>
        </div>
      </section>

      <LyceumWorkspace context={lyceumContext} />

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">модель работы</span>
            <h2 className="detail-title">
              Видимая лестница scope
              <InfoTip
                className="ml-2 inline-flex align-middle"
                content="Ликей должен явно показывать, в каком масштабе он отвечает, чтобы не путаться с каталогом или произвольным all-library chat."
                label="Подробнее о scope ladder"
              />
            </h2>
            <p className="card-summary section-summary-text">
              Первый foundation slice делает scope понятным ещё до того, как все режимы станут fully interactive.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>фрагмент</span>
            <span>книга</span>
            <span>автор</span>
            <span>личный контекст</span>
          </div>
        </div>

        <div className="hub-entry-grid">
          {lyceumScopes.map((scope) => (
            <article key={scope.title} className="panel hub-entry-card stack">
              <span className="kicker">{scope.status}</span>
              <h3 className="hub-entry-title">{scope.title}</h3>
              <p className="card-summary">{scope.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">быстрые входы</span>
            <h2 className="detail-title">С чего начать разговор с Ликеем</h2>
            <p className="card-summary section-summary-text">
              Ликей уже работает в режимах книги и фрагмента. Эта страница остаётся картой входов:
              откуда лучше зайти, чтобы не потерять нужный масштаб разговора.
            </p>
          </div>
          <div className="section-heading-meta">
            <span>book и passage уже активны</span>
            <span>author — следующий большой slice</span>
          </div>
        </div>

        <div className="hub-entry-grid">
          {lyceumModes.map((mode) => (
            <article key={mode.title} className="panel hub-entry-card stack">
              <span className="kicker">{mode.status}</span>
              <h3 className="hub-entry-title">{mode.title}</h3>
              <p className="card-summary">{mode.summary}</p>
              <div className="hub-entry-actions">
                <Button asChild variant="secondary">
                  <Link href={mode.href}>{mode.action}</Link>
                </Button>
              </div>
            </article>
          ))}

          <article className="panel hub-entry-card stack">
            <span className="kicker">личный слой</span>
            <h3 className="hub-entry-title">Собрать свой study-context</h3>
            <p className="card-summary">
              Когда у вас уже есть личная библиотека и приватный контекст чтения, Ликей сможет опираться на него,
              не превращаясь в расплывчатый whole-library assistant.
            </p>
            <div className="hub-entry-actions">
              <Button asChild variant="secondary">
                <Link href={personalContextHref}>{personalContextAction}</Link>
              </Button>
            </div>
          </article>
        </div>
      </section>

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">границы</span>
            <h2 className="detail-title">
              Что Ликей обещает и чего не обещает
              <InfoTip
                className="ml-2 inline-flex align-middle"
                content="Ликей должен оставаться product-grade AI слоем: показывать источник ответа, уважать границы корпуса и не маскироваться под магический all-knowing chatbot."
                label="Подробнее о границах Ликея"
              />
            </h2>
          </div>
          <div className="section-heading-meta">
            <span>grounded ответы</span>
            <span>никакого скрытого all-library fallback</span>
          </div>
        </div>

        <div className="detail-fact-grid">
          {lyceumBoundaries.map((boundary) => (
            <article key={boundary} className="detail-fact-card">
              <span className="detail-fact-label">Принцип</span>
              <strong>{boundary}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className="panel panel-content stack">
        <div className="section-heading">
          <div className="stack compact-gap section-heading-copy">
            <span className="kicker">дальше</span>
            <h2 className="detail-title">Место для будущего интеллектуального следа</h2>
            <p className="card-summary section-summary-text">
              Foundation slice сразу резервирует пространство под будущие разборы, сохранённые вопросы и study-artifacts,
              чтобы Ликей ощущался как продуктовая линия, а не временная вкладка с одним полем ввода.
            </p>
          </div>
        </div>

        <div className="hub-entry-grid">
          <article className="panel hub-entry-card stack">
            <span className="kicker">placeholder</span>
            <h3 className="hub-entry-title">Недавние разборы</h3>
            <p className="card-summary">
              Здесь появятся последние объяснения, book-level вопросы и возвращение к незавершённой интеллектуальной линии.
            </p>
          </article>

          <article className="panel hub-entry-card stack">
            <span className="kicker">placeholder</span>
            <h3 className="hub-entry-title">Сохранённые следы</h3>
            <p className="card-summary">
              Здесь позже будут жить заметки о разборе фрагмента, авторские линии и другие study-artifacts,
              которые не должны растворяться после одного ответа.
            </p>
          </article>
        </div>
      </section>
    </div>
  );
}