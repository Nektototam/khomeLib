import Link from 'next/link';

import { startAllEnabledScanAction } from '@/app/admin/actions';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { ErrorState } from '@/components/ui/error-state';
import { listIngestEvents, listScanJobs, listStorageRoots } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/client';

function formatDateTime(value: string | null): string {
  if (!value) {
    return '—';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default async function AdminIndexPage() {
  try {
    const [storageRoots, scanJobs, ingestEvents] = await Promise.all([
      listStorageRoots({ limit: 100 }),
      listScanJobs({ limit: 5 }),
      listIngestEvents({ limit: 5 }),
    ]);

    const enabledRoots = storageRoots.items.filter((item) => item.is_enabled).length;
    const runningJobs = scanJobs.items.filter((item) => item.status === 'running').length;
    const erroredJobs = scanJobs.items.filter((item) => item.status === 'error').length;
    const recentErrorEvents = ingestEvents.items.filter((item) => item.status === 'error').length;
    const hasActiveProcessing = runningJobs > 0;
    const hasAttentionNeeded = erroredJobs > 0 || recentErrorEvents > 0;

    return (
      <div className="stack">
        <AutoRefreshControl
          defaultEnabled={hasActiveProcessing}
          intervalSeconds={10}
          label="Live dashboard"
        />

        {hasAttentionNeeded ? (
          <NoticeBanner
            tone="error"
            title="Оператору нужно внимание"
            description={`Jobs с ошибками: ${erroredJobs}. Recent ingest errors: ${recentErrorEvents}.`}
          />
        ) : hasActiveProcessing ? (
          <NoticeBanner
            tone="info"
            title="Идёт фоновая обработка"
            description={`Сейчас выполняется ${runningJobs} active scan job.`}
          />
        ) : null}

        <section className="grid cards admin-summary-grid">
          <article className="panel panel-content stack compact-gap">
            <span className="kicker">sources</span>
            <h3 className="card-title">{storageRoots.total}</h3>
            <p className="card-summary">Подключённых источников: enabled {enabledRoots} / {storageRoots.total}</p>
          </article>
          <article className="panel panel-content stack compact-gap">
            <span className="kicker">scan jobs</span>
            <h3 className="card-title">{scanJobs.total}</h3>
            <p className="card-summary">Активных jobs: {runningJobs}, с ошибками: {erroredJobs}</p>
          </article>
          <article className="panel panel-content stack compact-gap">
            <span className="kicker">ingest events</span>
            <h3 className="card-title">{ingestEvents.total}</h3>
            <p className="card-summary">Недавних error events: {recentErrorEvents}</p>
          </article>
        </section>

        <section className="panel panel-content stack">
          <div className="admin-section-header">
            <div className="stack compact-gap">
              <span className="kicker">next actions</span>
              <h2 className="detail-title">Быстрые действия оператора</h2>
            </div>
            <div className="admin-actions-group">
              <form action={startAllEnabledScanAction}>
                <input type="hidden" name="mode" value="incremental" />
                <input type="hidden" name="return_path" value="/admin" />
                <button type="submit" className="button">Scan все enabled</button>
              </form>
              <Link href="/admin/storage-roots/new" className="link-button">
                Добавить источник
              </Link>
              <Link href="/admin/scan-jobs" className="link-button secondary">
                Открыть jobs
              </Link>
              <Link href="/admin/ingest-events" className="link-button secondary">
                Открыть ingest events
              </Link>
            </div>
          </div>
        </section>

        <section className="grid cards admin-dashboard-columns">
          <article className="panel panel-content stack">
            <div className="admin-section-header">
              <div className="stack compact-gap">
                <span className="kicker">recent jobs</span>
                <h2 className="card-title">Последние scan jobs</h2>
              </div>
              <Link href="/admin/scan-jobs" className="link-button secondary">
                Все jobs
              </Link>
            </div>
            {scanJobs.items.length > 0 ? (
              <div className="stack compact-gap">
                {scanJobs.items.map((job) => (
                  <Link key={job.id} href={`/admin/scan-jobs/${job.id}`} className="dashboard-list-item">
                    <strong>{job.id}</strong>
                    <span className="muted">{job.status} · {job.mode} · {formatDateTime(job.started_at)}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">Jobs пока нет.</p>
            )}
          </article>

          <article className="panel panel-content stack">
            <div className="admin-section-header">
              <div className="stack compact-gap">
                <span className="kicker">recent ingest</span>
                <h2 className="card-title">Последние ingest events</h2>
              </div>
              <Link href="/admin/ingest-events" className="link-button secondary">
                Все events
              </Link>
            </div>
            {ingestEvents.items.length > 0 ? (
              <div className="stack compact-gap">
                {ingestEvents.items.map((event) => (
                  <div key={event.id} className="dashboard-list-item">
                    <strong>{event.event_type}</strong>
                    <span className="muted">{event.status} · {formatDateTime(event.created_at)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">Ingest events пока нет.</p>
            )}
          </article>
        </section>
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить операторский dashboard.';

    return <ErrorState title="Dashboard недоступен" description={message} />;
  }
}
