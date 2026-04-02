import type { ReaderDescriptor } from '@/lib/types/reader';

type ReaderViewProps = {
  descriptor: ReaderDescriptor;
};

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

export function ReaderView({ descriptor }: ReaderViewProps) {
  const paragraphs = descriptor.content ? splitIntoParagraphs(descriptor.content.text) : [];
  const tone = toneMap[descriptor.reader_status];

  if (!descriptor.content) {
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
            <span>{descriptor.content.char_count} chars</span>
            {descriptor.content.language ? <span>{descriptor.content.language}</span> : null}
          </div>
        </div>
        <span className={`status-pill${tone === 'warn' ? ' warn' : ''}`}>
          {statusLabelMap[descriptor.reader_status]}
        </span>
      </div>

      {descriptor.status_message ? <p className="muted">{descriptor.status_message}</p> : null}

      <article className="reader-body">
        {paragraphs.length > 0 ? (
          paragraphs.map((paragraph, index) => <p key={`${descriptor.content_text_id}-${index}`}>{paragraph}</p>)
        ) : (
          <p>{descriptor.content.text}</p>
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