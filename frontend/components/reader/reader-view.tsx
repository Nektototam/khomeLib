'use client';

import Link from 'next/link';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useRouter } from 'next/navigation';

import {
  AuthRequiredError,
  ApiError,
  redirectToLogin,
} from '@/lib/api/client';
import {
  deletePersonalCopy,
  getReaderState,
  saveReaderState,
} from '@/lib/api/personalization';
import type { ReaderState } from '@/lib/types/personalization';
import type {
  ReaderCurrentPlace,
  ReaderDescriptor,
  ReaderResumeTarget,
} from '@/lib/types/reader';

import { Button } from '@/components/ui/button';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё нет активности';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function getChapterHint(
  descriptor: ReaderDescriptor,
  chapterId: string,
): string | null {
  const chapterIndex = descriptor.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (chapterIndex < 0) {
    return null;
  }

  const chapter = descriptor.chapters[chapterIndex];
  return chapter.depth > 1
    ? `Подраздел · уровень ${chapter.depth}`
    : `Раздел ${chapterIndex + 1}`;
}

function getDefaultCurrentPlace(
  descriptor: ReaderDescriptor,
): ReaderCurrentPlace | null {
  if (descriptor.chapters.length > 0) {
    const chapter = descriptor.chapters[0];
    return {
      label: chapter.title,
      hint: getChapterHint(descriptor, chapter.id),
      anchorId: chapter.id,
    };
  }

  if (descriptor.content) {
    return {
      label: 'Полный текст',
      hint: `${descriptor.content.char_count.toLocaleString('ru-RU')} знаков`,
      anchorId: null,
    };
  }

  return null;
}

function getDefaultLocator(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
): Record<string, unknown> {
  if (currentPlace?.anchorId) {
    return {
      anchor_id: currentPlace.anchorId,
      navigation_mode: 'chapters',
      navigation_label: currentPlace.label,
      navigation_hint: currentPlace.hint,
      reader_type: descriptor.reader_type,
    };
  }

  return {
    navigation_mode:
      descriptor.content?.mime_type === 'text/html'
        ? 'html-document'
        : 'full-document',
    navigation_label: currentPlace?.label ?? null,
    navigation_hint: currentPlace?.hint ?? null,
    reader_type: descriptor.reader_type,
  };
}

function getStateCurrentPlace(state: ReaderState | null): ReaderCurrentPlace | null {
  if (!state) {
    return null;
  }

  const anchorId =
    typeof state.current_locator.anchor_id === 'string'
      ? state.current_locator.anchor_id.trim() || null
      : null;
  const label = state.current_place_label?.trim() || null;
  const hint = state.current_place_hint?.trim() || null;

  if (!label && !hint && !anchorId) {
    return null;
  }

  return {
    label: label ?? 'Последнее место',
    hint,
    anchorId,
  };
}

function splitPlainText(text: string): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (paragraphs.length > 0) {
    return paragraphs;
  }

  return text
    .split('\n')
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function buildLocationSignature(currentPlace: ReaderCurrentPlace | null): string | null {
  if (!currentPlace) {
    return null;
  }

  return [currentPlace.anchorId ?? '', currentPlace.label, currentPlace.hint ?? ''].join('::');
}

function computeProgressPercent(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
): number {
  if (!currentPlace?.anchorId || descriptor.chapters.length === 0) {
    return 0;
  }

  const chapterIndex = descriptor.chapters.findIndex(
    (chapter) => chapter.id === currentPlace.anchorId,
  );
  if (chapterIndex <= 0) {
    return 0;
  }

  return Math.min(99, Math.round((chapterIndex / descriptor.chapters.length) * 100));
}

function buildReaderStatePayload(
  descriptor: ReaderDescriptor,
  currentPlace: ReaderCurrentPlace | null,
): {
  current_locator: Record<string, unknown>;
  progress_percent: number;
  view_preferences: Record<string, unknown>;
} {
  return {
    current_locator: getDefaultLocator(descriptor, currentPlace),
    progress_percent: computeProgressPercent(descriptor, currentPlace),
    view_preferences: {
      reader_type: descriptor.reader_type,
      source_format: descriptor.source_format,
    },
  };
}

function buildResumeTarget(
  basePath: string,
  descriptor: ReaderDescriptor,
  state: ReaderState | null,
): ReaderResumeTarget | null {
  const currentPlace = getStateCurrentPlace(state);
  if (!currentPlace || !state?.has_meaningful_progress) {
    return null;
  }

  if (!currentPlace.anchorId) {
    return {
      ...currentPlace,
      href: basePath,
    };
  }

  const hasKnownAnchor = descriptor.chapters.some(
    (chapter) => chapter.id === currentPlace.anchorId,
  );

  return {
    ...currentPlace,
    href: hasKnownAnchor ? `#${currentPlace.anchorId}` : basePath,
  };
}

export function ReaderView(
  { descriptor, basePath }: Readonly<ReaderViewProps>,
) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copyRemoved, setCopyRemoved] = useState(false);
  const [persistedReaderState, setPersistedReaderState] = useState<ReaderState | null>(null);
  const [readerStateHydrated, setReaderStateHydrated] = useState(false);
  const [activeSection, setActiveSection] = useState<ReaderCurrentPlace | null>(
    getDefaultCurrentPlace(descriptor),
  );
  const lastPersistedLocationRef = useRef<string | null>(null);
  const readerBodyRef = useRef<HTMLElement | null>(null);

  const plainTextParagraphs = useMemo(
    () => splitPlainText(descriptor.content?.text ?? ''),
    [descriptor.content?.text],
  );
  const defaultCurrentPlace = useMemo(
    () => getDefaultCurrentPlace(descriptor),
    [descriptor],
  );
  const currentPlace = activeSection ?? defaultCurrentPlace;
  const defaultLocationSignature = useMemo(
    () => buildLocationSignature(defaultCurrentPlace),
    [defaultCurrentPlace],
  );
  const resumeTarget = useMemo(
    () => buildResumeTarget(basePath, descriptor, persistedReaderState),
    [basePath, descriptor, persistedReaderState],
  );
  const currentLocationSignature = useMemo(
    () => buildLocationSignature(currentPlace),
    [currentPlace],
  );
  const isAtSavedPlace = Boolean(
    resumeTarget?.anchorId
      && currentPlace?.anchorId
      && resumeTarget.anchorId === currentPlace.anchorId,
  );

  useEffect(() => {
    let cancelled = false;

    async function hydrateReaderState() {
      try {
        const state = await getReaderState(descriptor.content_item_id);
        if (cancelled) {
          return;
        }

        const savedPlace = getStateCurrentPlace(state);
        lastPersistedLocationRef.current = buildLocationSignature(savedPlace);
        setPersistedReaderState(state);
        if (savedPlace) {
          setActiveSection(savedPlace);
        }
      } catch (error) {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }

        if (!(error instanceof ApiError && error.status === 404) && !cancelled) {
          setPersistedReaderState(null);
        }
      } finally {
        if (!cancelled) {
          setReaderStateHydrated(true);
        }
      }
    }

    void hydrateReaderState();

    return () => {
      cancelled = true;
    };
  }, [descriptor.content_item_id]);

  useEffect(() => {
    if (descriptor.content?.mime_type !== 'text/html' || !descriptor.content?.html) {
      return;
    }

    if (
      globalThis.window === undefined
      || typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const sectionElements = Array.from(
      document.querySelectorAll<HTMLElement>('.reader-document-html [id]'),
    ).filter((element) => element.id.trim().length > 0);

    if (sectionElements.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries.filter((entry) => entry.isIntersecting);
        if (visibleEntries.length === 0) {
          return;
        }

        const sortedEntries = [...visibleEntries].sort(
          (left, right) => left.boundingClientRect.top - right.boundingClientRect.top,
        );
        const closestEntry = sortedEntries[0];
        const element = closestEntry.target as HTMLElement;
        const chapter = descriptor.chapters.find(
          (item) => item.id === element.id,
        );

        setActiveSection({
          label: chapter?.title ?? 'Последнее место',
          hint: chapter ? getChapterHint(descriptor, chapter.id) : null,
          anchorId: element.id,
        });
      },
      {
        rootMargin: '-18% 0px -60% 0px',
        threshold: [0, 0.15, 0.35, 0.65],
      },
    );

    sectionElements.forEach((element) => observer.observe(element));

    return () => {
      observer.disconnect();
    };
  }, [descriptor.chapters, descriptor.content?.html, descriptor.content?.mime_type]);

  useEffect(() => {
    if (!readerStateHydrated || descriptor.content?.mime_type !== 'text/html') {
      return;
    }

    if (
      globalThis.window === undefined
      || globalThis.window.location.hash
    ) {
      return;
    }

    const anchorId = resumeTarget?.anchorId;
    if (!anchorId) {
      return;
    }

    const target = document.getElementById(anchorId);
    if (!target || typeof target.scrollIntoView !== 'function') {
      return;
    }

    target.scrollIntoView({ block: 'start', behavior: 'auto' });
  }, [descriptor.content?.mime_type, readerStateHydrated, resumeTarget?.anchorId]);

  useEffect(() => {
    if (!readerStateHydrated || currentLocationSignature === null || !currentPlace) {
      return;
    }

    if (
      !persistedReaderState
      && currentLocationSignature === defaultLocationSignature
    ) {
      return;
    }

    if (lastPersistedLocationRef.current === currentLocationSignature) {
      return;
    }

    const payload = buildReaderStatePayload(descriptor, currentPlace);

    void saveReaderState(descriptor.content_item_id, payload)
      .then((state) => {
        lastPersistedLocationRef.current = currentLocationSignature;
        setPersistedReaderState(state);
      })
      .catch((error) => {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
        }
      });
  }, [
    currentLocationSignature,
    currentPlace,
    defaultLocationSignature,
    descriptor,
    persistedReaderState,
    readerStateHydrated,
  ]);

  function handleDeleteCopy() {
    setDeleteError(null);
    startDeleteTransition(async () => {
      try {
        await deletePersonalCopy(descriptor.content_item_id);
        setCopyRemoved(true);
        router.refresh();
      } catch (error) {
        setDeleteError(
          error instanceof Error ? error.message : 'Не удалось удалить личную копию.',
        );
      }
    });
  }

  const personalCopy = copyRemoved ? null : descriptor.personal_copy;
  const hasRenderableHtml = descriptor.content?.mime_type === 'text/html' && !!descriptor.content?.html;
  const hasRenderableText = descriptor.content?.mime_type === 'text/plain' && plainTextParagraphs.length > 0;
  const currentProgress = Math.round(
    persistedReaderState?.progress_percent ?? computeProgressPercent(descriptor, currentPlace),
  );

  return (
    <section className="panel panel-content stack reader-shell">
      <div className="section-heading reader-header">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">reader</span>
          <h1 className="detail-title">{descriptor.title}</h1>
          <p className="muted">
            {descriptor.status_message ?? 'Материал открыт целиком для чтения.'}
          </p>
        </div>
        <div className="section-heading-meta">
          <span>{descriptor.reader_type}</span>
          <span>{descriptor.reader_status}</span>
          {descriptor.content ? <span>{descriptor.content.char_count.toLocaleString('ru-RU')} знаков</span> : null}
        </div>
      </div>

      <div className="reader-content-layout">
        <div className="stack reader-main-column">
          {resumeTarget ? (
            <section className="reader-resume-banner reader-toolbar-panel">
              <div className="stack reader-toolbar-copy compact-gap">
                <span className="kicker">resume</span>
                <h2 className="card-title">Вы остановились здесь</h2>
                <p className="muted">
                  {isAtSavedPlace
                    ? 'Сейчас вы на последнем сохранённом месте чтения.'
                    : resumeTarget.hint ?? 'Вернитесь к последнему сохранённому месту одним нажатием.'}
                </p>
              </div>
              {resumeTarget.href && !isAtSavedPlace ? (
                <Button asChild variant="secondary">
                  {resumeTarget.href.startsWith('#') ? (
                    <a href={resumeTarget.href}>Перейти к месту</a>
                  ) : (
                    <Link href={resumeTarget.href}>Перейти к месту</Link>
                  )}
                </Button>
              ) : (
                <span className="reader-resume-label">{resumeTarget.label}</span>
              )}
            </section>
          ) : null}

          <section className="reader-toolbar-panel reader-status-panel">
            <span className="kicker">current context</span>
            <h2 className="card-title">Где вы сейчас</h2>
            <div className="meta-list reader-meta-list">
              <span>Прогресс {currentProgress}%</span>
              <span>{currentPlace?.label ?? 'Холодный старт'}</span>
              {currentPlace?.hint ? <span>{currentPlace.hint}</span> : null}
              <span>
                Последний вход: {formatDateTime(persistedReaderState?.last_opened_at ?? null)}
              </span>
            </div>
          </section>

          {hasRenderableHtml ? (
            <article
              ref={readerBodyRef}
              className="reader-document reader-document-html reader-body reader-scroll-frame reader-rich-content"
              dangerouslySetInnerHTML={{ __html: descriptor.content?.html ?? '' }}
            />
          ) : null}

          {hasRenderableText ? (
            <article
              ref={readerBodyRef}
              className="reader-document reader-document-plain reader-body stack compact-gap"
            >
              {plainTextParagraphs.map((paragraph, index) => (
                <p
                  key={`${paragraph}-${paragraph.length}`}
                  id={`paragraph-${index}`}
                >
                  {paragraph}
                </p>
              ))}
            </article>
          ) : null}

          {!hasRenderableHtml && !hasRenderableText ? (
            <div className="panel stack compact-gap">
              <h2 className="card-title">Материал пока недоступен</h2>
              <p className="muted">
                {descriptor.status_message ?? 'Открыть этот материал для чтения сейчас нельзя.'}
              </p>
            </div>
          ) : null}
        </div>

        <aside className="stack reader-sidebar">
          {descriptor.chapters.length > 0 ? (
            <section className="panel panel-content stack reader-sidebar-card">
              <span className="kicker">navigation</span>
              <h2 className="card-title">Разделы</h2>
              <div className="reader-sidebar-list scrollable" aria-label="Навигация по разделам">
                {descriptor.chapters.map((chapter) => {
                  const isCurrent = currentPlace?.anchorId === chapter.id;

                  return (
                    <a
                      key={chapter.id}
                      href={`#${chapter.id}`}
                      className={`reader-sidebar-link${isCurrent ? ' current' : ''}`}
                      onClick={() => {
                        setActiveSection({
                          label: chapter.title,
                          hint: getChapterHint(descriptor, chapter.id),
                          anchorId: chapter.id,
                        });
                      }}
                    >
                      <strong>{chapter.title}</strong>
                      <span className="muted">
                        {getChapterHint(descriptor, chapter.id) ?? 'Открыть это место в тексте'}
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {personalCopy ? (
            <div className="panel panel-content stack reader-sidebar-card reader-copy-card">
              <span className="kicker">personal copy</span>
              <h2 className="card-title">Личная копия</h2>
              <p className="muted">
                Копия готова для чтения и полнотекстового поиска в вашей личной библиотеке.
              </p>
              <div className="section-heading-meta">
                <span>{personalCopy.char_count.toLocaleString('ru-RU')} знаков</span>
                <span>{personalCopy.storage_scope}</span>
              </div>
              <div className="detail-actions">
                <Button asChild variant="secondary">
                  <Link href="/me/search">Искать по моей библиотеке</Link>
                </Button>
                {personalCopy.deletion_supported ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleDeleteCopy}
                    disabled={isDeleting}
                  >
                    {isDeleting ? 'Удаляем…' : 'Удалить личную копию'}
                  </Button>
                ) : null}
              </div>
              {deleteError ? <p className="muted">{deleteError}</p> : null}
            </div>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
