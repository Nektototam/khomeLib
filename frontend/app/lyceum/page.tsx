import Link from 'next/link';

import { LyceumTrailPanels } from '@/components/lyceum/lyceum-trail-panels';
import { LyceumWorkspace } from '@/components/lyceum/lyceum-workspace';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';
import { EntryCard, PageHero, PageSection, SectionHeader } from '@/components/ui/page-shell';
import { parseLyceumContext } from '@/lib/lyceum';
import { getLyceumTrail } from '@/lib/server/personalization';
import { getCurrentSessionUser } from '@/lib/server/session';
import type { LyceumTrail } from '@/lib/types/personalization';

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
  const initialLyceumTrail: LyceumTrail | null = currentUser
    ? await (async () => {
        try {
          return await getLyceumTrail();
        } catch {
          return null;
        }
      })()
    : null;

  const personalContextHref = currentUser ? '/me/search' : '/login';
  const personalContextAction = currentUser
    ? 'Открыть личный поиск'
    : 'Войти и открыть личный поиск';

  return (
    <div className="stack hub-shell">
      <PageHero
        kicker="школа аристотеля"
        title="Ликей"
        summary="Каталог помогает найти. Reader помогает читать. Ликей помогает понимать: разбирать трудное место, удерживать нить книги и собирать линию автора внутри доступного корпуса."
        features={
          <ul className="hero-feature-points" aria-label="Что делает Ликей">
            <li className="hero-feature-point">
              Показывает понятный scope: фрагмент → книга → автор → личный контекст
            </li>
            <li className="hero-feature-point">
              Отвечает только по доступному тексту и не притворяется всезнайкой
            </li>
            <li className="hero-feature-point">
              Готовит место для будущих разборов, заметок и интеллектуального следа
            </li>
          </ul>
        }
        actions={
          <>
            <Button asChild>
              <Link href="/catalog">Выбрать книгу для разговора</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href={personalContextHref}>{personalContextAction}</Link>
            </Button>
          </>
        }
        aside={
          <div className="stack compact-gap">
            <SectionHeader
              kicker="scope ladder"
              title="Сначала понять, потом спрашивать"
              summary="Ликей не начинается с магического чата по всей библиотеке. Он двигается от малого к большому: от фрагмента к книге, от книги к автору, и только потом к личной линии чтения."
            />
            <div className="hero-meta-list">
              <span>passage → book → author → personal library</span>
              <span>grounded AI вместо свободного философского дыма</span>
            </div>
          </div>
        }
        asideClassName="stack compact-gap"
      />

      <LyceumWorkspace context={lyceumContext} isAuthenticated={Boolean(currentUser)} />

      <PageSection>
        <SectionHeader
          kicker="модель работы"
          title={
            <>
              Видимая лестница scope
              <InfoTip
                className="ml-2 inline-flex align-middle"
                content="Ликей должен явно показывать, в каком масштабе он отвечает, чтобы не путаться с каталогом или произвольным all-library chat."
                label="Подробнее о scope ladder"
              />
            </>
          }
          summary="Первый foundation slice делает scope понятным ещё до того, как все режимы станут fully interactive."
          meta={
            <>
              <span>фрагмент</span>
              <span>книга</span>
              <span>автор</span>
              <span>личный контекст</span>
            </>
          }
        />

        <div className="hub-entry-grid">
          {lyceumScopes.map((scope) => (
            <EntryCard
              key={scope.title}
              kicker={scope.status}
              title={scope.title}
              summary={scope.description}
            />
          ))}
        </div>
      </PageSection>

      <PageSection>
        <SectionHeader
          kicker="быстрые входы"
          title="С чего начать разговор с Ликеем"
          summary="Ликей уже работает в режимах книги и фрагмента. Эта страница остаётся картой входов: откуда лучше зайти, чтобы не потерять нужный масштаб разговора."
          meta={
            <>
              <span>book и passage уже активны</span>
              <span>author — следующий большой slice</span>
            </>
          }
        />

        <div className="hub-entry-grid">
          {lyceumModes.map((mode) => (
            <EntryCard
              key={mode.title}
              kicker={mode.status}
              title={mode.title}
              summary={mode.summary}
              actions={
                <Button asChild variant="secondary">
                  <Link href={mode.href}>{mode.action}</Link>
                </Button>
              }
            />
          ))}

          <EntryCard
            kicker="личный слой"
            title="Собрать свой study-context"
            summary="Когда у вас уже есть личная библиотека и приватный контекст чтения, Ликей сможет опираться на него, не превращаясь в расплывчатый whole-library assistant."
            actions={
              <Button asChild variant="secondary">
                <Link href={personalContextHref}>{personalContextAction}</Link>
              </Button>
            }
          />
        </div>
      </PageSection>

      <PageSection>
        <SectionHeader
          kicker="границы"
          title={
            <>
              Что Ликей обещает и чего не обещает
              <InfoTip
                className="ml-2 inline-flex align-middle"
                content="Ликей должен оставаться product-grade AI слоем: показывать источник ответа, уважать границы корпуса и не маскироваться под магический all-knowing chatbot."
                label="Подробнее о границах Ликея"
              />
            </>
          }
          meta={
            <>
              <span>grounded ответы</span>
              <span>никакого скрытого all-library fallback</span>
            </>
          }
        />

        <div className="detail-fact-grid">
          {lyceumBoundaries.map((boundary) => (
            <article key={boundary} className="detail-fact-card">
              <span className="detail-fact-label">Принцип</span>
              <strong>{boundary}</strong>
            </article>
          ))}
        </div>
      </PageSection>

      <LyceumTrailPanels initialTrail={initialLyceumTrail} isAuthenticated={Boolean(currentUser)} />
    </div>
  );
}
