'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

import { deletePersonalCopy, saveReaderState } from '@/lib/api/personalization';
import type { ReaderDescriptor } from '@/lib/types/reader';

import { Button } from '@/components/ui/button';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
  basePath: string;
};

function getDefaultLocator(descriptor: ReaderDescriptor): Record<string, unknown> {
  if (descriptor.chapters.length > 0) {
    return {
      anchor_id: descriptor.chapters[0]?.id ?? null,
      navigation_mode: 'chapters',
    };
  }

  return {
    navigation_mode: descriptor.content?.mime_type === 'text/html' ? 'html-document' : 'full-document',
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

export function ReaderView({ descriptor, basePath }: ReaderViewProps) {
  const router = useRouter();
  const [isDeleting, startDeleteTransition] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copyRemoved, setCopyRemoved] = useState(false);

  const plainTextParagraphs = useMemo(
    () => splitPlainText(descriptor.content?.text ?? ''),
    [descriptor.content?.text],
  );

  useEffect(() => {
    void saveReaderState(descriptor.content_item_id, {
      current_locator: getDefaultLocator(descriptor),
      progress_percent: 0,
      view_preferences: {
        reader_type: descriptor.reader_type,
        source_format: descriptor.source_format,
      },
    }).catch(() => undefined);
  }, [
    descriptor.chapters,
    descriptor.content?.mime_type,
    descriptor.content_item_id,
    descriptor.reader_type,
    descriptor.source_format,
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

  return (
    <section className="panel panel-content stack reader-shell">
      <div className="section-heading reader-header">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">reader</span>
          <h1 className="detail-title">{descriptor.title}</h1>
          <p className="muted">
            {descriptor.status_message ?? 'Reader открывает материал целиком, без служебной пагинации.'}
          </p>
        </div>
        <div className="section-heading-meta">
          <span>{descriptor.reader_type}</span>
          <span>{descriptor.reader_status}</span>
          {descriptor.content ? <span>{descriptor.content.char_count.toLocaleString('ru-RU')} знаков</span> : null}
        </div>
      </div>

      {descriptor.chapters.length > 0 ? (
        <nav className="stack compact-gap" aria-label="Навигация по разделам">
          <h2 className="card-title">Разделы</h2>
          <div className="detail-actions">
            {descriptor.chapters.map((chapter) => (
              <Button key={chapter.id} asChild variant="secondary">
                <Link href={`${basePath}#${chapter.id}`}>{chapter.title}</Link>
              </Button>
            ))}
          </div>
        </nav>
      ) : null}

      {personalCopy ? (
        <div className="panel stack compact-gap reader-copy-card">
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
              <Button type="button" variant="secondary" onClick={handleDeleteCopy} disabled={isDeleting}>
                {isDeleting ? 'Удаляем…' : 'Удалить личную копию'}
              </Button>
            ) : null}
          </div>
          {deleteError ? <p className="muted">{deleteError}</p> : null}
        </div>
      ) : null}

      {hasRenderableHtml ? (
        <article
          className="reader-document reader-document-html"
          dangerouslySetInnerHTML={{ __html: descriptor.content?.html ?? '' }}
        />
      ) : null}

      {hasRenderableText ? (
        <article className="reader-document reader-document-plain stack compact-gap">
          {plainTextParagraphs.map((paragraph, index) => (
            <p key={`paragraph-${index}`} id={`paragraph-${index}`}>
              {paragraph}
            </p>
          ))}
        </article>
      ) : null}

      {!hasRenderableHtml && !hasRenderableText ? (
        <div className="panel stack compact-gap">
          <h2 className="card-title">Материал пока недоступен</h2>
          <p className="muted">
            {descriptor.status_message ?? 'Текст ещё не подготовлен или для этого формата reader пока не поддерживается.'}
          </p>
        </div>
      ) : null}
    </section>
  );
}
