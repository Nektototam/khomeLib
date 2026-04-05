import type { TextStatusDto } from '@/lib/types/content-items';

type ContentItemTextStatusProps = {
  textStatus: TextStatusDto;
};

const statusMap: Record<
  TextStatusDto['embedding_status'],
  { label: string; tone: 'ok' | 'warn'; description: string }
> = {
  'not-indexed': {
    label: 'Текст ещё не подготовлен',
    tone: 'warn',
    description: 'Reader и AI пока работают ограниченно: сканирование ещё не сформировало навигационные текстовые метаданные.',
  },
  pending: {
    label: 'Подготовка продолжается',
    tone: 'warn',
    description: 'Фоновая обработка уже идёт: текст в БД не хранится, а навигационные метаданные и embeddings ещё догоняют.',
  },
  ready: {
    label: 'Метаданные текста готовы',
    tone: 'ok',
    description: 'Материал можно безопасно открывать: reader создаст личную копию, а AI использует metadata-only pipeline.',
  },
  partial: {
    label: 'Подготовлено частично',
    tone: 'warn',
    description: 'Часть навигационных метаданных уже доступна, но отдельные сегменты ещё могут быть не обработаны.',
  },
  error: {
    label: 'Есть проблема с подготовкой текста',
    tone: 'warn',
    description: 'Нужна повторная обработка или операторская проверка ingest-пайплайна.',
  },
};

export function ContentItemTextStatus({ textStatus }: ContentItemTextStatusProps) {
  const status = statusMap[textStatus.embedding_status];

  return (
    <section className="panel panel-content stack detail-status-card">
      <span className="kicker">metadata-only text pipeline</span>
      <h2 className="card-title detail-status-title">Подготовка текста для reader и AI</h2>
      <span className={`status-pill${status.tone === 'warn' ? ' warn' : ''}`}>{status.label}</span>
      <p className="muted detail-status-summary">{status.description}</p>

      <div className="detail-status-stats">
        <article className="detail-status-stat">
          <span className="detail-fact-label">Текст</span>
          <strong>{textStatus.has_text ? 'доступен' : 'пока нет'}</strong>
        </article>
        <article className="detail-status-stat">
          <span className="detail-fact-label">Подготовлено</span>
          <strong>{textStatus.prepared_segment_count}</strong>
        </article>
        <article className="detail-status-stat">
          <span className="detail-fact-label">Стратегия</span>
          <strong>{textStatus.text_storage_strategy}</strong>
        </article>
      </div>
    </section>
  );
}
