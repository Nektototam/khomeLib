import type { TextStatusDto } from '@/lib/types/content-items';

type ContentItemTextStatusProps = {
  textStatus: TextStatusDto;
};

const statusMap: Record<TextStatusDto['embedding_status'], { label: string; tone: 'ok' | 'warn' }> = {
  'not-indexed': { label: 'Текст ещё не извлечён', tone: 'warn' },
  pending: { label: 'Текст готовится', tone: 'warn' },
  ready: { label: 'Текст готов', tone: 'ok' },
  partial: { label: 'Текст готов частично', tone: 'warn' },
  error: { label: 'Есть проблема с текстовым слоем', tone: 'warn' },
};

export function ContentItemTextStatus({ textStatus }: ContentItemTextStatusProps) {
  const status = statusMap[textStatus.embedding_status];

  return (
    <section className="panel panel-content stack">
      <span className="kicker">text readiness</span>
      <h2>Готовность для reader / AI</h2>
      <span className={`status-pill${status.tone === 'warn' ? ' warn' : ''}`}>{status.label}</span>
      <div className="meta-list">
        <span>{textStatus.has_text ? 'has text' : 'no text'}</span>
        <span>{textStatus.chunk_count} chunks</span>
        <span>{textStatus.embedding_status}</span>
      </div>
    </section>
  );
}
