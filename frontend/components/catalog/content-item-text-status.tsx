import type { TextStatusDto } from '@/lib/types/content-items';

type ContentItemTextStatusProps = {
  textStatus: TextStatusDto;
};

const statusMap: Record<
  TextStatusDto['embedding_status'],
  { label: string; tone: 'ok' | 'warn'; description: string }
> = {
  'not-indexed': {
    label: 'Текст ещё не извлечён',
    tone: 'warn',
    description: 'Reader и AI пока будут работать ограниченно, пока ingestion не подготовит текстовый слой.',
  },
  pending: {
    label: 'Текст готовится',
    tone: 'warn',
    description: 'Фоновая обработка уже началась, и material скоро будет лучше подготовлен для чтения и semantic-поиска.',
  },
  ready: {
    label: 'Текст готов',
    tone: 'ok',
    description: 'Материал готов для reader-сценариев и AI-поиска по извлечённому тексту.',
  },
  partial: {
    label: 'Текст готов частично',
    tone: 'warn',
    description: 'Часть текстового слоя уже доступна, но некоторые сегменты ещё могут быть не обработаны.',
  },
  error: {
    label: 'Есть проблема с текстовым слоем',
    tone: 'warn',
    description: 'Нужна повторная обработка или операторская проверка ingest-пайплайна.',
  },
};

export function ContentItemTextStatus({ textStatus }: ContentItemTextStatusProps) {
  const status = statusMap[textStatus.embedding_status];

  return (
    <section className="panel panel-content stack detail-status-card">
      <span className="kicker">text layer</span>
      <h2 className="card-title detail-status-title">Готовность для reader и AI</h2>
      <span className={`status-pill${status.tone === 'warn' ? ' warn' : ''}`}>{status.label}</span>
      <p className="muted detail-status-summary">{status.description}</p>

      <div className="detail-status-stats">
        <article className="detail-status-stat">
          <span className="detail-fact-label">Текст</span>
          <strong>{textStatus.has_text ? 'доступен' : 'пока нет'}</strong>
        </article>
        <article className="detail-status-stat">
          <span className="detail-fact-label">Чанки</span>
          <strong>{textStatus.chunk_count}</strong>
        </article>
        <article className="detail-status-stat">
          <span className="detail-fact-label">Статус</span>
          <strong>{textStatus.embedding_status}</strong>
        </article>
      </div>
    </section>
  );
}
