'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

import { startAllEnabledScanAction } from '@/app/admin/actions';
import { AdminPageHero, AdminPageShell, AdminSectionCard } from '@/components/admin/admin-shell';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { Button } from '@/components/ui/button';
import { listIngestEvents, listScanJobs, listStorageRoots } from '@/lib/api/admin';
import { useLiveData } from '@/lib/hooks/use-live-data';
import type {
  IngestEventDto,
  PaginatedResponse,
  ScanJobDto,
  StorageRootDto,
} from '@/lib/types/admin';

type DashboardData = {
  storageRoots: PaginatedResponse<StorageRootDto>;
  scanJobs: PaginatedResponse<ScanJobDto>;
  ingestEvents: PaginatedResponse<IngestEventDto>;
};

type LiveAdminDashboardProps = {
  initialData: DashboardData;
};

function formatDateTime(value: string | null): string {
  if (!value) {
    return '—';
  }

  return new Date(value).toLocaleString('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function LiveAdminDashboard({ initialData }: LiveAdminDashboardProps) {
  const initialHasActiveProcessing = useMemo(
    () =>
      initialData.scanJobs.items.some(
        (item) => item.status === 'queued' || item.status === 'running',
      ),
    [initialData.scanJobs.items],
  );
  const [isLiveEnabled, setIsLiveEnabled] = useState(initialHasActiveProcessing);

  const refreshDashboard = useCallback(async () => {
    const [storageRoots, scanJobs, ingestEvents] = await Promise.all([
      listStorageRoots({ limit: 100 }),
      listScanJobs({ limit: 5 }),
      listIngestEvents({ limit: 5 }),
    ]);

    return {
      storageRoots,
      scanJobs,
      ingestEvents,
    };
  }, []);

  const { data, errorMessage, isRefreshing, refresh } = useLiveData({
    initialData,
    fetcher: refreshDashboard,
  });

  const enabledRoots = data.storageRoots.items.filter((item) => item.is_enabled).length;
  const runningJobs = data.scanJobs.items.filter((item) => item.status === 'running').length;
  const queuedJobs = data.scanJobs.items.filter((item) => item.status === 'queued').length;
  const erroredJobs = data.scanJobs.items.filter((item) => item.status === 'error').length;
  const recentErrorEvents = data.ingestEvents.items.filter(
    (item) => item.status === 'error',
  ).length;
  const hasActiveProcessing = runningJobs > 0 || queuedJobs > 0;
  const hasAttentionNeeded = erroredJobs > 0 || recentErrorEvents > 0;

  useEffect(() => {
    if (!hasActiveProcessing) {
      setIsLiveEnabled(false);
    }
  }, [hasActiveProcessing]);

  return (
    <AdminPageShell>
      <AdminPageHero
        kicker="operator console"
        title="Панель управления библиотекой"
        summary="Контролируйте источники, очереди сканирования и ingest-события из одного спокойного operator view — без ощущения, что вы случайно попали в raw SQL admin."
        meta={
          <>
            <span>источников {data.storageRoots.total}</span>
            <span>enabled {enabledRoots}</span>
            <span>active jobs {runningJobs + queuedJobs}</span>
            <span>recent ingest errors {recentErrorEvents}</span>
          </>
        }
        actions={
          <>
            <form action={startAllEnabledScanAction}>
              <input type="hidden" name="mode" value="incremental" />
              <input type="hidden" name="return_path" value="/admin" />
              <Button type="submit">Incremental scan всех enabled</Button>
            </form>
            <form action={startAllEnabledScanAction}>
              <input type="hidden" name="mode" value="full" />
              <input type="hidden" name="return_path" value="/admin" />
              <Button type="submit" variant="secondary">
                Full scan всех enabled
              </Button>
            </form>
            <Button asChild variant="secondary">
              <Link href="/admin/users">Пользователи</Link>
            </Button>
            <Button asChild>
              <Link href="/admin/storage-roots/new">Добавить источник</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/admin/storage-roots">Источники</Link>
            </Button>
          </>
        }
      />

      <AutoRefreshControl
        isEnabled={isLiveEnabled}
        onEnabledChange={setIsLiveEnabled}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        intervalSeconds={10}
        label="Live dashboard"
      />

      {errorMessage ? (
        <NoticeBanner
          tone="error"
          title="Live dashboard временно недоступен"
          description={`${errorMessage} Пока показываем последние успешно загруженные данные.`}
        />
      ) : null}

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
          description={`Сейчас выполняется ${runningJobs} running job и ждут старта ${queuedJobs} queued jobs.`}
        />
      ) : null}

      <section className="admin-stat-grid admin-summary-grid">
        <article className="admin-stat-card">
          <span className="kicker">sources</span>
          <strong className="admin-stat-value">{enabledRoots}</strong>
          <p className="card-summary">
            Активных источников {enabledRoots} из {data.storageRoots.total}. Они участвуют в
            следующих scan jobs.
          </p>
        </article>
        <article className="admin-stat-card">
          <span className="kicker">scan jobs</span>
          <strong className="admin-stat-value">{runningJobs + queuedJobs}</strong>
          <p className="card-summary">
            Сейчас выполняются или ждут старта jobs: running {runningJobs}, queued {queuedJobs}.
          </p>
        </article>
        <article className="admin-stat-card">
          <span className="kicker">attention</span>
          <strong className="admin-stat-value">{erroredJobs + recentErrorEvents}</strong>
          <p className="card-summary">
            Jobs и events, которым может потребоваться ручная проверка оператора.
          </p>
        </article>
        <article className="admin-stat-card">
          <span className="kicker">recent ingest</span>
          <strong className="admin-stat-value">{data.ingestEvents.total}</strong>
          <p className="card-summary">
            Последние ingest-события помогают понять, как проходит импорт и где появились ошибки.
          </p>
        </article>
      </section>

      <AdminSectionCard
        kicker="next actions"
        title="Быстрые действия оператора"
        summary="Самые частые шаги: запустить новый scan, перейти к источникам или открыть live-очередь заданий."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/admin/scan-jobs">Открыть jobs</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/admin/ingest-events">Открыть ingest events</Link>
            </Button>
          </>
        }
      />

      <section className="grid cards admin-dashboard-columns">
        <AdminSectionCard
          className="stack"
          kicker="recent jobs"
          title="Последние scan jobs"
          titleClassName="card-title"
          summary="Очередь задач в компактном виде: что стартовало, что завершилось и что требует внимания."
          actions={
            <Button asChild variant="secondary">
              <Link href="/admin/scan-jobs">Все jobs</Link>
            </Button>
          }
        >
            {data.scanJobs.items.length > 0 ? (
              <div className="stack compact-gap">
                {data.scanJobs.items.map((job) => (
                  <Link
                    key={job.id}
                    href={`/admin/scan-jobs/${job.id}`}
                    className="dashboard-list-item"
                  >
                    <strong>{job.id}</strong>
                    <span className="muted">
                      {job.status} · {job.mode} · {formatDateTime(job.started_at)}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="muted">Jobs пока нет.</p>
            )}
        </AdminSectionCard>

        <AdminSectionCard
          className="stack"
          kicker="recent ingest"
          title="Последние ingest events"
          titleClassName="card-title"
          summary="Диагностические события по парсингу и импорту — быстрый способ понять, где ingest проходит гладко, а где нет."
          actions={
            <Button asChild variant="secondary">
              <Link href="/admin/ingest-events">Все events</Link>
            </Button>
          }
        >
            {data.ingestEvents.items.length > 0 ? (
              <div className="stack compact-gap">
                {data.ingestEvents.items.map((event) => (
                  <div key={event.id} className="dashboard-list-item">
                    <strong>{event.event_type}</strong>
                    <span className="muted">
                      {event.status} · {formatDateTime(event.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">Ingest events пока нет.</p>
            )}
        </AdminSectionCard>
      </section>
    </AdminPageShell>
  );
}
