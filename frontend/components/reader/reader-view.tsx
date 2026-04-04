'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { buttonVariants } from '@/components/ui/button';
import { getCurrentUser } from '@/lib/api/auth';
import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { getReaderState, saveReaderState } from '@/lib/api/personalization';
import { cn } from '@/lib/utils';
import type { UserSummary } from '@/lib/types/auth';
import type { ReaderState } from '@/lib/types/personalization';
import type { ReaderChunkPage, ReaderDescriptor } from '@/lib/types/reader';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
  hasExplicitChunkOffset?: boolean;
};

type StoredReaderPosition = {
  chunkOffset: number;
  chunkLimit: number;
};

const READER_STORAGE_PREFIX = 'khomelib-reader-position:';

const toneMap: Record<ReaderDescriptor['reader_status'], 'ok' | 'warn'> = {
  ready: 'ok',
  fallback: 'warn',
  pending: 'warn',
  unavailable: 'warn',
};

const statusLabelMap: Record<ReaderDescriptor['reader_status'], string> = {
  ready: 'Reader готов',
  fallback: 'Используется fallback reader',
  pending: 'Reader ещё готовится',
  unavailable: 'Reader недоступен',
};

const statusDescriptionMap: Record<ReaderDescriptor['reader_status'], string> = {
  ready: 'Материал подготовлен для спокойного чтения и удобной навигации по тексту.',
  fallback: 'Доступно упрощённое текстовое представление: читать уже можно, но часть структуры может быть потеряна.',
  pending: 'Текстовый слой ещё собирается. Reader откроется в более полном виде после завершения обработки.',
  unavailable: 'Сейчас материал нельзя открыть в читательском режиме — попробуйте позже или вернитесь к исходному файлу.',
};

const readerTypeLabelMap: Record<ReaderDescriptor['reader_type'], string> = {
  'fb2-html': 'FB2 reader',
  'epub-html': 'EPUB reader',
  'plain-text': 'Plain text reader',
  'pdf-placeholder': 'PDF placeholder',
  unavailable: 'Reader unavailable',
};

function splitIntoParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function buildReaderHref(basePath: string, chunkOffset: number, chunkLimit: number): string {
  const params = new URLSearchParams({
    chunk_offset: String(chunkOffset),
    chunk_limit: String(chunkLimit),
  });
  return `${basePath}?${params.toString()}`;
}

function getReaderStorageKey(contentItemId: string): string {
  return `${READER_STORAGE_PREFIX}${contentItemId}`;
}

function getChunkPageOffset(chunkIndex: number, chunkLimit: number): number {
  return Math.floor(chunkIndex / chunkLimit) * chunkLimit;
}

function formatSourceFormat(value: string | null): string | null {
  return value ? value.toUpperCase() : null;
}

function readStoredReaderPosition(contentItemId: string): StoredReaderPosition | null {
  try {
    const rawValue = window.localStorage.getItem(getReaderStorageKey(contentItemId));
    if (!rawValue) {
      return null;
    }

    const parsed = JSON.parse(rawValue) as Partial<StoredReaderPosition>;
    const chunkOffset = Number(parsed.chunkOffset);
    const chunkLimit = Number(parsed.chunkLimit);

    if (!Number.isFinite(chunkOffset) || !Number.isFinite(chunkLimit) || chunkLimit <= 0) {
      return null;
    }

    return {
      chunkOffset,
      chunkLimit,
    };
  } catch {
    return null;
  }
}

function normalizeRemoteReaderPosition(state: ReaderState): StoredReaderPosition | null {
  const locator = state.current_locator as Record<string, unknown>;
  const chunkOffset = Number(locator.chunk_offset);
  const chunkLimit = Number(locator.chunk_limit);

  if (!Number.isFinite(chunkOffset) || !Number.isFinite(chunkLimit) || chunkLimit <= 0) {
    return null;
  }

  return {
    chunkOffset,
    chunkLimit,
  };
}

function renderChunkParagraphs(chunk: ReaderChunkPage): ReactNode {
  const paragraphs = splitIntoParagraphs(chunk.chunk_text);

  return paragraphs.length > 0
    ? paragraphs.map((paragraph, index) => (
        <p key={`${chunk.chunk_index}-${index}`}>{paragraph}</p>
      ))
    : <p>{chunk.chunk_text}</p>;
}

export function ReaderView({
  descriptor,
  basePath,
  hasExplicitChunkOffset = false,
}: ReaderViewProps) {
  const [sessionUser, setSessionUser] = useState<UserSummary | null | undefined>(undefined);
  const paragraphs = descriptor.content ? splitIntoParagraphs(descriptor.content.text) : [];
  const tone = toneMap[descriptor.reader_status];
  const hasChunkedContent = descriptor.total_chunks > 0;
  const hasPreviousPage = hasChunkedContent && descriptor.chunk_offset > 0;
  const hasNextPage =
    hasChunkedContent && descriptor.chunk_offset + descriptor.chunk_limit < descriptor.total_chunks;
  const previousOffset = Math.max(0, descriptor.chunk_offset - descriptor.chunk_limit);
  const nextOffset = descriptor.chunk_offset + descriptor.chunk_limit;
  const currentChunkStart = descriptor.chunks.length > 0 ? descriptor.chunk_offset + 1 : 0;
  const currentChunkEnd =
    descriptor.chunks.length > 0 ? descriptor.chunk_offset + descriptor.chunks.length : 0;
  const readerTypeLabel = readerTypeLabelMap[descriptor.reader_type];
  const statusDescription = statusDescriptionMap[descriptor.reader_status];
  const sourceFormatLabel = formatSourceFormat(descriptor.source_format);
  const visibleLocatorSeeds = descriptor.locator_seeds.slice(0, 6);
  const visibleChapters = descriptor.chapters.slice(0, 8);

  useEffect(() => {
    let cancelled = false;

    getCurrentUser()
      .then((user) => {
        if (!cancelled) {
          setSessionUser(user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSessionUser(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasChunkedContent || hasExplicitChunkOffset || sessionUser === undefined) {
      return;
    }

    let cancelled = false;

    async function hydrateReaderPosition() {
      let savedPosition: StoredReaderPosition | null = null;

      if (sessionUser) {
        try {
          const remoteState = await getReaderState(descriptor.content_item_id);
          savedPosition = normalizeRemoteReaderPosition(remoteState);
        } catch (error) {
          if (error instanceof AuthRequiredError) {
            redirectToLogin(error.returnTo);
            return;
          }

          savedPosition = null;
        }
      }

      if (savedPosition === null) {
        savedPosition = readStoredReaderPosition(descriptor.content_item_id);
      }

      if (
        cancelled
        || savedPosition === null
        || savedPosition.chunkOffset <= 0
        || savedPosition.chunkOffset === descriptor.chunk_offset
      ) {
        return;
      }

      window.location.replace(
        buildReaderHref(basePath, savedPosition.chunkOffset, savedPosition.chunkLimit),
      );
    }

    void hydrateReaderPosition();

    return () => {
      cancelled = true;
    };
  }, [
    basePath,
    descriptor.chunk_offset,
    descriptor.content_item_id,
    hasChunkedContent,
    hasExplicitChunkOffset,
    sessionUser,
  ]);

  useEffect(() => {
    if (!hasChunkedContent || (!hasExplicitChunkOffset && descriptor.chunk_offset === 0)) {
      return;
    }

    try {
      window.localStorage.setItem(
        getReaderStorageKey(descriptor.content_item_id),
        JSON.stringify({
          chunkOffset: descriptor.chunk_offset,
          chunkLimit: descriptor.chunk_limit,
        }),
      );
    } catch {
      // Ignore storage persistence failures in local/dev environments.
    }

    if (sessionUser) {
      void saveReaderState(descriptor.content_item_id, {
        current_locator: {
          chunk_offset: descriptor.chunk_offset,
          chunk_limit: descriptor.chunk_limit,
          reader_type: descriptor.reader_type,
        },
        progress_percent:
          descriptor.total_chunks > 0
            ? Math.min(100, ((descriptor.chunk_offset + descriptor.chunks.length) / descriptor.total_chunks) * 100)
            : 0,
        view_preferences: {
          source_format: descriptor.source_format,
          chunk_limit: descriptor.chunk_limit,
        },
      }).catch((error) => {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }

        // Ignore sync hiccups; local fallback still preserves the reading position.
      });
    }
  }, [
    descriptor.chunks.length,
    descriptor.chunk_limit,
    descriptor.chunk_offset,
    descriptor.content_item_id,
    descriptor.reader_type,
    descriptor.source_format,
    descriptor.total_chunks,
    hasChunkedContent,
    hasExplicitChunkOffset,
    sessionUser,
  ]);

  if (!descriptor.content && !hasChunkedContent) {
    return (
      <section className="panel panel-content stack reader-shell reader-empty-state">
        <span className="kicker">reader</span>
        <h1 className="detail-title">{descriptor.title}</h1>
        <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
          {statusLabelMap[descriptor.reader_status]}
        </span>
        <p className="muted">
          {descriptor.status_message ?? statusDescription}
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack reader-shell">
      <div className="reader-hero">
        <div className="stack reader-hero-copy">
          <span className="kicker">reader</span>
          <h1 className="detail-title">{descriptor.title}</h1>
          <p className="reader-hero-summary">
            {descriptor.status_message ?? statusDescription}
          </p>
          <div className="meta-list reader-meta-list">
            <span>{readerTypeLabel}</span>
            {sourceFormatLabel ? <span>{sourceFormatLabel}</span> : null}
            {descriptor.content?.language ? <span>{descriptor.content.language}</span> : null}
            {hasChunkedContent ? <span>{descriptor.total_chunks} фрагментов</span> : null}
            {!hasChunkedContent && descriptor.content ? <span>{descriptor.content.char_count} символов</span> : null}
            <span>{sessionUser ? 'позиция синхронизируется с профилем' : 'позиция сохраняется локально'}</span>
          </div>
        </div>
        <div className="reader-status-panel">
          <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
            {statusLabelMap[descriptor.reader_status]}
          </span>
          <div className="reader-stat-grid">
            <article className="reader-stat-card">
              <span className="detail-fact-label">Тип reader</span>
              <strong>{readerTypeLabel}</strong>
            </article>
            <article className="reader-stat-card">
              <span className="detail-fact-label">Текущее окно</span>
              <strong>
                {hasChunkedContent
                  ? descriptor.chunks.length > 0
                    ? `${currentChunkStart}-${currentChunkEnd}`
                    : 'пустая страница'
                  : 'полный текст'}
              </strong>
            </article>
            <article className="reader-stat-card">
              <span className="detail-fact-label">Навигация</span>
              <strong>{hasChunkedContent ? `${descriptor.total_chunks} фрагментов` : 'один поток чтения'}</strong>
            </article>
          </div>
        </div>
      </div>

      <div className="reader-content-layout">
        <div className="stack reader-main-column">
          {hasChunkedContent ? (
            <div className="reader-pagination reader-toolbar-panel">
              <span className="muted">
                {descriptor.chunks.length > 0
                  ? `Показаны фрагменты ${currentChunkStart}-${currentChunkEnd} из ${descriptor.total_chunks}`
                  : `На этой странице нет фрагментов. Всего подготовлено ${descriptor.total_chunks}`}
              </span>
              <div className="reader-pagination-actions">
                {hasPreviousPage ? (
                  <Link
                    href={buildReaderHref(basePath, previousOffset, descriptor.chunk_limit)}
                    className={buttonVariants({ variant: 'secondary' })}
                  >
                    ← Предыдущая страница
                  </Link>
                ) : (
                  <span
                    className={cn(buttonVariants({ variant: 'secondary' }), 'pointer-events-none opacity-50')}
                    aria-disabled="true"
                  >
                    ← Предыдущая страница
                  </span>
                )}

                {hasNextPage ? (
                  <Link
                    href={buildReaderHref(basePath, nextOffset, descriptor.chunk_limit)}
                    className={buttonVariants({ variant: 'secondary' })}
                  >
                    Следующая страница →
                  </Link>
                ) : (
                  <span
                    className={cn(buttonVariants({ variant: 'secondary' }), 'pointer-events-none opacity-50')}
                    aria-disabled="true"
                  >
                    Следующая страница →
                  </span>
                )}
              </div>
            </div>
          ) : null}

          <article className="reader-body reader-reading-surface">
            {hasChunkedContent ? (
              descriptor.chunks.length > 0 ? (
                descriptor.chunks.map((chunk) => (
                  <section key={`${descriptor.content_item_id}-${chunk.chunk_index}`} className="reader-chunk stack">
                    <div className="reader-chunk-header">
                      {chunk.section_label ? (
                        <span className="kicker">{chunk.section_label}</span>
                      ) : (
                        <span className="reader-chunk-index">Фрагмент #{chunk.chunk_index + 1}</span>
                      )}
                    </div>
                    <div className="stack reader-chunk-copy">{renderChunkParagraphs(chunk)}</div>
                  </section>
                ))
              ) : (
                <p className="muted">На этой странице больше нет подготовленных фрагментов.</p>
              )
            ) : paragraphs.length > 0 ? (
              paragraphs.map((paragraph, index) => <p key={`${descriptor.content_text_id}-${index}`}>{paragraph}</p>)
            ) : (
              <p>{descriptor.content?.text ?? ''}</p>
            )}
          </article>
        </div>

        <aside className="reader-sidebar stack">
          <section className="panel panel-content stack reader-sidebar-card">
            <span className="kicker">reading notes</span>
            <h2 className="card-title">О режиме чтения</h2>
            <p className="muted">
              Reader запоминает последнюю позицию на этом устройстве и старается вернуть вас к ней при следующем открытии материала.
            </p>
          </section>

          {visibleChapters.length > 0 ? (
            <section className="panel panel-content stack reader-sidebar-card">
              <span className="kicker">chapters</span>
              <h2 className="card-title">Навигация по главам</h2>
              <div className="reader-sidebar-list">
                {visibleChapters.map((chapter, index) => {
                  const chapterSeed =
                    chapter.locator_seed_index !== null
                      ? descriptor.locator_seeds[chapter.locator_seed_index] ?? null
                      : null;
                  const chapterHref =
                    chapterSeed !== null
                      ? buildReaderHref(
                          basePath,
                          getChunkPageOffset(chapterSeed.chunk_index, descriptor.chunk_limit),
                          descriptor.chunk_limit,
                        )
                      : null;

                  return chapterHref ? (
                    <Link key={chapter.id} href={chapterHref} className="reader-sidebar-link">
                      <strong>{chapter.title}</strong>
                      <span className="muted">Глава {index + 1}</span>
                    </Link>
                  ) : (
                    <div key={chapter.id} className="reader-sidebar-link static">
                      <strong>{chapter.title}</strong>
                      <span className="muted">Глава {index + 1}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {visibleLocatorSeeds.length > 0 ? (
            <section className="panel panel-content stack reader-sidebar-card">
              <span className="kicker">locator seeds</span>
              <h2 className="card-title">Быстрый переход по фрагментам</h2>
              <div className="reader-sidebar-list">
                {visibleLocatorSeeds.map((seed) => (
                  <Link
                    key={`${descriptor.content_item_id}-${seed.chunk_index}`}
                    href={buildReaderHref(
                      basePath,
                      getChunkPageOffset(seed.chunk_index, descriptor.chunk_limit),
                      descriptor.chunk_limit,
                    )}
                    className="reader-sidebar-link"
                  >
                    <strong>{seed.label ?? `Фрагмент ${seed.chunk_index + 1}`}</strong>
                    <span className="muted">
                      chunk #{seed.chunk_index}
                      {seed.char_start !== null ? ` · start ${seed.char_start}` : ''}
                      {seed.char_end !== null ? ` · end ${seed.char_end}` : ''}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </aside>
      </div>
    </section>
  );
}