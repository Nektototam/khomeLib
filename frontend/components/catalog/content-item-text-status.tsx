'use client';

import Link from 'next/link';
import { useState } from 'react';

import { addPersonalCopy } from '@/lib/api/personalization';
import { formatPreparedPlaces } from '@/lib/formatters/catalog-readiness';
import type { TextStatusDto } from '@/lib/types/content-items';
import type { PersonalCopy } from '@/lib/types/personalization';

import { Button } from '@/components/ui/button';

type ContentItemTextStatusProps = {
  textStatus: TextStatusDto;
  contentItemId: string;
  personalCopy: PersonalCopy | null;
  isAuthenticated: boolean;
};

function getReaderStatus(textStatus: TextStatusDto): { label: string; tone: 'ok' | 'warn'; description: string } {
  switch (textStatus.embedding_status) {
    case 'ready':
      return {
        label: 'Можно открыть',
        tone: 'ok',
        description: 'Книгу уже можно читать, а навигация по тексту готова.',
      };
    case 'pending':
      return textStatus.has_text
        ? {
            label: 'Можно открыть',
            tone: 'ok',
            description: 'Книгу уже можно читать. Навигация по тексту и подсказки станут точнее чуть позже.',
          }
        : {
            label: 'Подготовка ещё идёт',
            tone: 'warn',
            description: 'Книга появится для чтения чуть позже. Сейчас идёт подготовка.',
          };
    case 'partial':
      return {
        label: textStatus.has_text ? 'Можно открыть' : 'Почти готово',
        tone: 'warn',
        description: textStatus.has_text
          ? 'Книгу уже можно читать, но навигация по тексту ещё собирается.'
          : 'Подготовка почти завершена, но чтение пока может работать не полностью.',
      };
    case 'error':
      return {
        label: 'Есть проблема с подготовкой',
        tone: 'warn',
        description: 'Сейчас открыть книгу может не получиться. Попробуйте позже.',
      };
    case 'not-indexed':
    default:
      return {
        label: 'Пока недоступно',
        tone: 'warn',
        description: 'Книга уже есть в каталоге, но для чтения она ещё не подготовлена.',
      };
  }
}

const availabilityMap: Record<
  NonNullable<PersonalCopy>['availability_status'],
  { label: string; description: string }
> = {
  absent: {
    label: 'Ещё не в личной библиотеке',
    description: 'Добавьте материал к себе, чтобы искать по содержимому и быстро возвращаться к нему.',
  },
  ready: {
    label: 'Уже в личной библиотеке',
    description: 'Можно читать и искать по содержимому в своей библиотеке.',
  },
  stale: {
    label: 'Копию нужно обновить',
    description: 'Источник изменился. Откройте книгу заново или добавьте её ещё раз.',
  },
  error: {
    label: 'Не удалось добавить',
    description: 'Попробуйте снова позже или проверьте источник файла.',
  },
};

export function ContentItemTextStatus({
  textStatus,
  contentItemId,
  personalCopy,
  isAuthenticated,
}: ContentItemTextStatusProps) {
  const status = getReaderStatus(textStatus);
  const [availability, setAvailability] = useState<PersonalCopy | null>(personalCopy);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const availabilityStatus = availability ? availabilityMap[availability.availability_status] : null;
  const preparedPlaces = formatPreparedPlaces(textStatus);
  const showPreparedPlaces = textStatus.prepared_segment_count > 0;

  async function handleAddToLibrary() {
    try {
      setIsSubmitting(true);
      const nextAvailability = await addPersonalCopy(contentItemId);
      setAvailability(nextAvailability);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="panel panel-content stack detail-status-card">
      <h2 className="card-title detail-status-title">Чтение и личная библиотека</h2>
      <span className={`status-pill${status.tone === 'warn' ? ' warn' : ''}`}>{status.label}</span>
      <p className="muted detail-status-summary">{status.description}</p>

      {showPreparedPlaces ? <p className="muted detail-status-summary">Навигация по тексту: {preparedPlaces}</p> : null}

      {availability && availabilityStatus ? (
        <div className="stack compact-gap">
          <span className={`status-pill${availability.availability_status !== 'ready' ? ' warn' : ''}`}>
            {availabilityStatus.label}
          </span>
          <p className="muted detail-status-summary">{availabilityStatus.description}</p>
        </div>
      ) : null}

      {isAuthenticated ? (
        <div className="detail-actions">
          {availability?.availability_status !== 'ready' ? (
            <Button type="button" onClick={handleAddToLibrary} disabled={isSubmitting}>
              {isSubmitting ? 'Готовим личную копию…' : 'Добавить в личную библиотеку'}
            </Button>
          ) : null}
          <Button asChild variant="secondary">
            <Link href="/me/search">Искать по моей библиотеке</Link>
          </Button>
        </div>
      ) : (
        <p className="muted">
          Войдите в аккаунт, чтобы сохранять книги в личную библиотеку и искать по содержимому.
        </p>
      )}
    </section>
  );
}
