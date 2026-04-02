import Link from 'next/link';

import type { StorageRootDto } from '@/lib/types/admin';

type StorageRootsTableProps = {
  items: StorageRootDto[];
  startScanAction: (formData: FormData) => void | Promise<void>;
  toggleEnabledAction: (formData: FormData) => void | Promise<void>;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return 'ещё не сканировался';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function StorageRootsTable({
  items,
  startScanAction,
  toggleEnabledAction,
}: StorageRootsTableProps) {
  if (items.length === 0) {
    return (
      <section className="panel panel-content stack">
        <span className="kicker">storage roots</span>
        <h2 className="detail-title">Источники пока не добавлены</h2>
        <p className="muted">
          Сначала подключите хотя бы один NAS share или каталог документов, затем запустите scan.
        </p>
        <div>
          <Link href="/admin/storage-roots/new" className="link-button">
            Добавить первый источник
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="panel panel-content stack">
      <div className="admin-section-header">
        <div className="stack compact-gap">
          <span className="kicker">storage roots</span>
          <h2 className="detail-title">Подключённые источники</h2>
        </div>
        <Link href="/admin/storage-roots/new" className="link-button">
          Добавить источник
        </Link>
      </div>

      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Источник</th>
              <th>Режим</th>
              <th>Состояние</th>
              <th>Последний scan</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className="stack compact-gap">
                    <strong>{item.name}</strong>
                    <div className="meta-list">
                      <span>{item.source_type}</span>
                      <span>priority {item.priority}</span>
                      <span>{item.trust_level}</span>
                    </div>
                    <span className="muted admin-path">{item.root_path}</span>
                  </div>
                </td>
                <td>
                  <div className="stack compact-gap">
                    <span>{item.scan_mode}</span>
                    <span className="muted">id: {item.id}</span>
                  </div>
                </td>
                <td>
                  <span className={`status-pill${item.is_enabled ? '' : ' warn'}`}>
                    {item.is_enabled ? 'enabled' : 'disabled'}
                  </span>
                </td>
                <td>{formatDateTime(item.last_scan_at)}</td>
                <td>
                  <div className="admin-actions-group">
                    <form action={startScanAction}>
                      <input type="hidden" name="storage_root_id" value={item.id} />
                      <input type="hidden" name="mode" value="incremental" />
                      <input type="hidden" name="return_path" value="/admin/storage-roots" />
                      <button type="submit" className="button secondary">
                        Запустить scan
                      </button>
                    </form>
                    <form action={toggleEnabledAction}>
                      <input type="hidden" name="storage_root_id" value={item.id} />
                      <input
                        type="hidden"
                        name="next_enabled"
                        value={item.is_enabled ? 'false' : 'true'}
                      />
                      <input type="hidden" name="return_path" value="/admin/storage-roots" />
                      <button type="submit" className="button secondary">
                        {item.is_enabled ? 'Disable' : 'Enable'}
                      </button>
                    </form>
                    <Link
                      href={`/admin/scan-jobs?storage_root_id=${item.id}`}
                      className="link-button secondary"
                    >
                      История jobs
                    </Link>
                    <Link
                      href={`/admin/storage-roots/${item.id}`}
                      className="link-button secondary"
                    >
                      Детали
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
