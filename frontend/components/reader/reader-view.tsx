'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useEffect } from 'react';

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

  useEffect(() => {
    if (!hasChunkedContent || hasExplicitChunkOffset) {
      return;
    }

    const savedPosition = readStoredReaderPosition(descriptor.content_item_id);
    if (
      savedPosition === null
      || savedPosition.chunkOffset <= 0
      || savedPosition.chunkOffset === descriptor.chunk_offset
    ) {
      return;
    }

    window.location.replace(
      buildReaderHref(basePath, savedPosition.chunkOffset, savedPosition.chunkLimit),
    );
  }, [
    basePath,
    descriptor.chunk_offset,
    descriptor.content_item_id,
    hasChunkedContent,
    hasExplicitChunkOffset,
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
  }, [
    descriptor.chunk_limit,
    descriptor.chunk_offset,
    descriptor.content_item_id,
    hasChunkedContent,
    hasExplicitChunkOffset,
  ]);

  if (!descriptor.content && !hasChunkedContent) {
    return (
      <section className="panel panel-content stack reader-shell">
        <span className="kicker">reader</span>
        <h2 className="detail-title">{descriptor.title}</h2>
        <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
          {statusLabelMap[descriptor.reader_status]}
        </span>
        <p className="muted">
          {descriptor.status_message ?? 'Reader пока не может показать readable представление этого материала.'}
        </p>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack reader-shell">
      <div className="reader-toolbar">
        <div className="stack reader-toolbar-copy">
          <span className="kicker">reader</span>
          <h2 className="detail-title">{descriptor.title}</h2>
          <div className="meta-list">
            <span>{descriptor.reader_type}</span>
            {descriptor.source_format ? <span>{descriptor.source_format}</span> : null}
            {hasChunkedContent ? (
              <span>
                {descriptor.total_chunks} chunks total
              </span>
            ) : descriptor.content ? (
              <span>{descriptor.content.char_count} chars</span>
            ) : null}
            {hasChunkedContent ? (
              <span>
                {descriptor.chunks.length > 0
                  ? `chunks ${currentChunkStart}-${currentChunkEnd}`
                  : 'empty chunk page'}
              </span>
            ) : null}
            {descriptor.content?.language ? <span>{descriptor.content.language}</span> : null}
          </div>
        </div>
        <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
          {statusLabelMap[descriptor.reader_status]}
        </span>
      </div>

      {descriptor.status_message ? <p className="muted">{descriptor.status_message}</p> : null}

      {hasChunkedContent ? (
        <div className="reader-pagination">
          <span className="muted">
            {descriptor.chunks.length > 0
              ? `Показаны чанки ${currentChunkStart}-${currentChunkEnd} из ${descriptor.total_chunks}`
              : `Чанки не найдены на этой странице. Всего чанков: ${descriptor.total_chunks}`}
          </span>
          <div className="reader-pagination-actions">
            {hasPreviousPage ? (
              <Link
                href={buildReaderHref(basePath, previousOffset, descriptor.chunk_limit)}
                className="link-button secondary"
              >
                ← Предыдущая страница
              </Link>
            ) : (
              <span className="link-button secondary disabled" aria-disabled="true">
                ← Предыдущая страница
              </span>
            )}

            {hasNextPage ? (
              <Link
                href={buildReaderHref(basePath, nextOffset, descriptor.chunk_limit)}
                className="link-button secondary"
              >
                Следующая страница →
              </Link>
            ) : (
              <span className="link-button secondary disabled" aria-disabled="true">
                Следующая страница →
              </span>
            )}
          </div>
        </div>
      ) : null}

      <article className="reader-body">
        {hasChunkedContent ? (
          descriptor.chunks.length > 0 ? (
            descriptor.chunks.map((chunk) => (
              <section key={`${descriptor.content_item_id}-${chunk.chunk_index}`} className="reader-chunk stack">
                {chunk.section_label ? <span className="kicker">{chunk.section_label}</span> : null}
                <div className="stack reader-chunk-copy">{renderChunkParagraphs(chunk)}</div>
              </section>
            ))
          ) : (
            <p className="muted">На этой странице больше нет чанков.</p>
          )
        ) : paragraphs.length > 0 ? (
          paragraphs.map((paragraph, index) => <p key={`${descriptor.content_text_id}-${index}`}>{paragraph}</p>)
        ) : (
          <p>{descriptor.content?.text ?? ''}</p>
        )}
      </article>

      {descriptor.locator_seeds.length > 0 ? (
        <section className="stack">
          <span className="kicker">locator seeds</span>
          <div className="reader-locator-list">
            {descriptor.locator_seeds.slice(0, 5).map((seed) => (
              <div key={`${descriptor.content_item_id}-${seed.chunk_index}`} className="file-item">
                <div className="file-meta">
                  <strong>{seed.label ?? `Chunk ${seed.chunk_index + 1}`}</strong>
                  <div className="meta-list">
                    <span>chunk #{seed.chunk_index}</span>
                    {seed.char_start !== null ? <span>start {seed.char_start}</span> : null}
                    {seed.char_end !== null ? <span>end {seed.char_end}</span> : null}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </section>
  );
}