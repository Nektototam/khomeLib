import type { IngestEventDto } from '@/lib/types/admin';

type IngestEventsTableProps = {
  items: IngestEventDto[];
};

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function formatPayload(payload: IngestEventDto['payload_json']): string {
  return JSON.stringify(payload, null, 2);
}

export function IngestEventsTable({ items }: IngestEventsTableProps) {
  if (items.length === 0) {
    return (
      <section className="panel panel-content stack">
        <span className="kicker">ingest events</span>
        <h2 className="detail-title">Подходящих ingest events нет</h2>
        <p className="muted">После scan или фонового импорта здесь появятся диагностические события.</p>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack">
      <span className="kicker">ingest events</span>
      <h2 className="detail-title">История ingest events</h2>
      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Тип</th>
              <th>Статус</th>
              <th>content_file_id</th>
              <th>Время</th>
              <th>Payload</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="stack compact-gap">
                    <strong>{item.event_type}</strong>
                    <span className="muted">id: {item.id}</span>
                  </div>
                </td>
                <td>
                  <span className={`status-pill${item.status === 'error' ? ' warn' : ''}`}>
                    {item.status}
                  </span>
                </td>
                <td className="admin-path">{item.content_file_id}</td>
                <td>{formatDateTime(item.created_at)}</td>
                <td>
                  <pre className="payload-preview">{formatPayload(item.payload_json)}</pre>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}