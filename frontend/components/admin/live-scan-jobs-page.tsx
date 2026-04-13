'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import { bulkDeleteTerminalScanJobsAction } from '@/app/admin/actions';
import { AdminPagination } from '@/components/admin/admin-pagination';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { ScanJobsProgressOverview } from '@/components/admin/scan-job-progress';
import { ScanJobsTable } from '@/components/admin/scan-jobs-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { listScanJobs } from '@/lib/api/admin';
import {
  formatScanMetricValue,
  formatScanProgressTimestamp,
} from '@/lib/formatters/scan-job-progress';
import { useLiveData } from '@/lib/hooks/use-live-data';
import type {
  PaginatedResponse,
  ScanJobsCatalogSummary,
  ScanJobDto,
  ScanJobStatus,
  StorageRootDto,
} from '@/lib/types/admin';

type QueryValue = string | string[] | undefined;

type LiveScanJobsPageProps = {
  initialJobsResponse: PaginatedResponse<ScanJobDto>;
  storageRoots: StorageRootDto[];
  catalogSummary: ScanJobsCatalogSummary;
  status?: string;
  storageRootId?: string;
  limit: number;
  offset: number;
  error?: string;
  deleted?: string;
  bulkDeleted?: string;
  archivedCount?: string;
  pauseRequested?: string;
  cancelRequested?: string;
  resumed?: string;
  currentParams: Record<string, QueryValue>;
};

const TERMINAL_SCAN_JOB_STATUSES: ScanJobStatus[] = ['completed', 'cancelled', 'error'];

function isTerminalScanJobStatus(status: string | undefined): status is ScanJobStatus {
  return TERMINAL_SCAN_JOB_STATUSES.includes(status as ScanJobStatus);
}

function buildBulkCleanupReturnPath(
  status: string | undefined,
  storageRootId: string | undefined,
  limit: number,
): string {
  const searchParams = new URLSearchParams();
  if (status) {
    searchParams.set('status', status);
  }
  if (storageRootId) {
    searchParams.set('storage_root_id', storageRootId);
  }
  searchParams.set('limit', String(limit));

  const query = searchParams.toString();
  return query ? `/admin/scan-jobs?${query}` : '/admin/scan-jobs';
}

export function LiveScanJobsPage({
  initialJobsResponse,
  storageRoots,
  catalogSummary,
  status,
  storageRootId,
  limit,
  offset,
  error,
  deleted,
  bulkDeleted,
  archivedCount,
  pauseRequested,
  cancelRequested,
  resumed,
  currentParams,
}: Readonly<LiveScanJobsPageProps>) {
  const [isLiveEnabled, setIsLiveEnabled] = useState(
    status === 'running' || status === 'queued' || status === undefined,
  );

  const refreshJobs = useCallback(
    () =>
      listScanJobs({
        status,
        storageRootId,
        limit,
        offset,
      }),
    [limit, offset, status, storageRootId],
  );

  const {
    data: jobsResponse,
    errorMessage,
    isRefreshing,
    refresh,
  } = useLiveData({
    initialData: initialJobsResponse,
    fetcher: refreshJobs,
  });

  const runningJobs = jobsResponse.items.filter((job) => job.status === 'running').length;
  const queuedJobs = jobsResponse.items.filter((job) => job.status === 'queued').length;
  const pausedJobs = jobsResponse.items.filter((job) => job.status === 'paused').length;
  const visibleTerminalJobs = jobsResponse.items.filter((job) =>
    isTerminalScanJobStatus(job.status),
  );
  const archiveStatuses = isTerminalScanJobStatus(status) ? [status] : TERMINAL_SCAN_JOB_STATUSES;
  const bulkCleanupReturnPath = buildBulkCleanupReturnPath(status, storageRootId, limit);

  return (
    <div className="stack admin-page-shell">
      <Card asChild className="stack admin-hero p-6">
        <section>
          <div className="admin-section-header">
            <div className="stack admin-hero-copy">
              <span className="kicker">scan jobs</span>
              <h1 className="detail-title">Очередь и история scan jobs</h1>
              <p className="card-summary admin-page-summary">
                Здесь удобно отслеживать поток заданий: какие источники сейчас обрабатываются, где
                появились ошибки и как продвигается очередная волна ingest.
              </p>
              <div className="meta-list admin-context-list">
                <span>всего jobs {jobsResponse.total}</span>
                <span>running {runningJobs}</span>
                <span>queued {queuedJobs}</span>
                <span>paused {pausedJobs}</span>
                {status ? <span>фильтр по статусу: {status}</span> : <span>все статусы</span>}
                {storageRootId ? (
                  <span>фильтр по источнику включён</span>
                ) : (
                  <span>все источники</span>
                )}
              </div>
            </div>
            <div className="admin-actions-group admin-hero-actions">
              <Button asChild variant="secondary">
                <Link href="/admin/storage-roots">Источники</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/admin">Dashboard</Link>
              </Button>
              {visibleTerminalJobs.length > 0 ? (
                <form action={bulkDeleteTerminalScanJobsAction}>
                  <input type="hidden" name="return_path" value={bulkCleanupReturnPath} />
                  <input type="hidden" name="statuses" value={archiveStatuses.join(',')} />
                  {storageRootId ? (
                    <input type="hidden" name="storage_root_id" value={storageRootId} />
                  ) : null}
                  <Button type="submit" variant="secondary">
                    Очистить terminal history
                  </Button>
                </form>
              ) : null}
            </div>
          </div>
        </section>
      </Card>

      <AutoRefreshControl
        isEnabled={isLiveEnabled}
        onEnabledChange={setIsLiveEnabled}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        intervalSeconds={8}
        label="Live scan jobs"
      />
      {errorMessage ? (
        <NoticeBanner
          tone="error"
          title="Live refresh scan jobs временно недоступен"
          description={`${errorMessage} Таблица показывает последнюю успешную выборку.`}
        />
      ) : null}
      {error ? (
        <NoticeBanner tone="error" title="Не удалось выполнить действие" description={error} />
      ) : null}
      {deleted ? (
        <NoticeBanner
          tone="success"
          title="Scan job удалён из истории"
          description="Задание больше не показывается в общем списке, но связанные ingest-результаты сохранены."
        />
      ) : null}
      {bulkDeleted ? (
        <NoticeBanner
          tone="success"
          title="Terminal history очищена"
          description={`Из стандартной истории скрыто ${archivedCount ?? '0'} terminal job по текущему cleanup scope.`}
        />
      ) : null}
      {pauseRequested ? (
        <NoticeBanner
          tone="success"
          title="Запрос на паузу отправлен"
          description="Worker завершит текущий безопасный шаг и переведёт job в paused."
        />
      ) : null}
      {cancelRequested ? (
        <NoticeBanner
          tone="success"
          title="Запрос на отмену отправлен"
          description="Для queued job отмена применяется сразу, для running — на ближайшей безопасной точке."
        />
      ) : null}
      {resumed ? (
        <NoticeBanner
          tone="success"
          title="Scan job возобновлён"
          description="Job снова помещён в очередь и продолжит выполнение с сохранённого checkpoint."
        />
      ) : null}

      <Card asChild className="stack p-6">
        <section>
          <div className="stack compact-gap">
            <span className="kicker">catalog</span>
            <h2 className="detail-title">Корпус и persistent ingest</h2>
            <p className="card-summary admin-section-summary">
              Этот блок опирается на уже сохранённые catalog tables по текущему scope и не
              уменьшается, когда terminal scan jobs скрываются из стандартной истории.
            </p>
            <div className="meta-list">
              <span>scope: {catalogSummary.scopeLabel}</span>
              <span>источников в scope {formatScanMetricValue(catalogSummary.rootsInScope)}</span>
              {catalogSummary.latestScanAt ? (
                <span>
                  последний scan root:{' '}
                  {formatScanProgressTimestamp(
                    new Date(catalogSummary.latestScanAt).getTime() / 1000,
                  )}
                </span>
              ) : (
                <span>последний scan root ещё не зафиксирован</span>
              )}
            </div>
          </div>

          <section className="admin-stat-grid admin-summary-grid">
            <article className="admin-stat-card">
              <span className="kicker">catalog</span>
              <strong className="admin-stat-value">
                {formatScanMetricValue(catalogSummary.entriesTotal)}
              </strong>
              <p className="card-summary">
                Единиц хранения в каталоге по текущему scope. Это persistent-метрика, а не сумма по
                истории job.
              </p>
            </article>
            <article className="admin-stat-card">
              <span className="kicker">books</span>
              <strong className="admin-stat-value">
                {formatScanMetricValue(catalogSummary.booksTotal)}
              </strong>
              <p className="card-summary">
                Книжных карточек уже сохранено и они не исчезают при archive/delete scan history.
              </p>
            </article>
            <article className="admin-stat-card">
              <span className="kicker">documents</span>
              <strong className="admin-stat-value">
                {formatScanMetricValue(catalogSummary.documentsTotal)}
              </strong>
              <p className="card-summary">Документных карточек в том же persistent корпусе.</p>
            </article>
          </section>
        </section>
      </Card>

      <Card asChild className="stack p-6">
        <section>
          <div className="stack compact-gap">
            <span className="kicker">progress</span>
            <h2 className="detail-title">Прогресс по видимым job</h2>
            <p className="card-summary admin-section-summary">
              Блок показывает только сумму счётчиков по job из текущей видимой выборки. После
              archive/delete terminal history эти цифры могут уменьшаться, даже если persistent
              корпус уже сохранён.
            </p>
          </div>
          <ScanJobsProgressOverview items={jobsResponse.items} />
        </section>
      </Card>

      <Card asChild className="stack admin-filter-panel p-6">
        <section>
          <div className="admin-section-header">
            <div className="stack compact-gap">
              <span className="kicker">filters</span>
              <h2 className="detail-title">Фильтры scan jobs</h2>
              <p className="card-summary admin-section-summary">
                Сузьте поток по статусу или конкретному источнику, чтобы быстрее найти проблемный
                участок очереди.
              </p>
              {visibleTerminalJobs.length > 0 ? (
                <p className="muted">
                  Bulk cleanup архивирует terminal jobs из стандартной истории и не трогает
                  ingest-данные.
                </p>
              ) : null}
            </div>
          </div>

          <form className="search-form admin-filter-form" method="get">
            <Select name="status" defaultValue={status ?? ''} className="admin-filter-control">
              <option value="">Все статусы</option>
              <option value="queued">queued</option>
              <option value="running">running</option>
              <option value="paused">paused</option>
              <option value="cancelled">cancelled</option>
              <option value="completed">completed</option>
              <option value="error">error</option>
            </Select>
            <Select
              name="storage_root_id"
              defaultValue={storageRootId ?? ''}
              className="admin-filter-control"
            >
              <option value="">Все источники</option>
              {storageRoots.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary">
              Применить
            </Button>
          </form>
        </section>
      </Card>

      <ScanJobsTable items={jobsResponse.items} storageRoots={storageRoots} />
      <AdminPagination
        total={jobsResponse.total}
        limit={jobsResponse.limit}
        offset={jobsResponse.offset}
        pathname="/admin/scan-jobs"
        currentParams={currentParams}
        label="Пагинация scan jobs"
        itemNounForms={['задание', 'задания', 'заданий']}
      />
    </div>
  );
}
