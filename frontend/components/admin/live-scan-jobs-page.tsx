'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';

import { bulkDeleteTerminalScanJobsAction } from '@/app/admin/actions';
import { AdminPageHero, AdminPageShell, AdminSectionCard } from '@/components/admin/admin-shell';
import { AdminPagination } from '@/components/admin/admin-pagination';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { ScanJobLiveStatus } from '@/components/admin/scan-job-live-status';
import { ScanJobsTable } from '@/components/admin/scan-jobs-table';
import { Button } from '@/components/ui/button';
import { ConfirmActionDialog } from '@/components/ui/confirm-action-dialog';
import { Field, FieldLabel, FormActions } from '@/components/ui/form-layout';
import { Select } from '@/components/ui/select';
import { listScanJobs } from '@/lib/api/admin';
import {
  formatScanMetricValue,
  formatScanProgressTimestamp,
  isLiveScanJobStatus,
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
  const liveJobs = jobsResponse.items.filter((job) => isLiveScanJobStatus(job.status));
  const visibleTerminalJobs = jobsResponse.items.filter((job) =>
    isTerminalScanJobStatus(job.status),
  );
  const archiveStatuses = isTerminalScanJobStatus(status) ? [status] : TERMINAL_SCAN_JOB_STATUSES;
  const bulkCleanupReturnPath = buildBulkCleanupReturnPath(status, storageRootId, limit);

  return (
    <AdminPageShell>
      <AdminPageHero
        kicker="scan jobs"
        title="Очередь и история заданий"
        summary="Текущий проход, уже сохранённый каталог и история заданий. Каталог не уменьшается, когда вы чистите историю."
        meta={
          <>
            <span>всего заданий {jobsResponse.total}</span>
            <span>выполняется {runningJobs}</span>
            <span>в очереди {queuedJobs}</span>
            <span>на паузе {pausedJobs}</span>
            {status ? <span>фильтр по статусу: {status}</span> : <span>все статусы</span>}
            {storageRootId ? <span>фильтр по источнику включён</span> : <span>все источники</span>}
          </>
        }
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/admin/storage-roots">Источники</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="/admin">Панель</Link>
            </Button>
            {visibleTerminalJobs.length > 0 ? (
              <ConfirmActionDialog
                triggerLabel="Очистить историю"
                title="Очистить историю заданий?"
                description="Terminal jobs будут скрыты из стандартной истории. Ingest-данные и карточки книг не изменятся."
                confirmLabel="Очистить историю"
                action={bulkDeleteTerminalScanJobsAction}
                hiddenFields={{
                  return_path: bulkCleanupReturnPath,
                  statuses: archiveStatuses.join(','),
                  storage_root_id: storageRootId || undefined,
                }}
              />
            ) : null}
          </>
        }
      />

      <AutoRefreshControl
        isEnabled={isLiveEnabled}
        onEnabledChange={setIsLiveEnabled}
        onRefresh={refresh}
        isRefreshing={isRefreshing}
        intervalSeconds={8}
        label="Автообновление"
      />
      {errorMessage ? (
        <NoticeBanner
          tone="error"
          title="Автообновление заданий временно недоступно"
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

      {liveJobs.length > 0 ? (
        <AdminSectionCard
          kicker="live"
          title="Сейчас"
          summary="Живой проход на сервере. Это не размер библиотеки: файлы этого задания и карточки в каталоге — разные числа."
        >
          <div className="stack">
            {liveJobs.map((job) => (
              <ScanJobLiveStatus
                key={job.id}
                job={job}
                storageRoots={storageRoots}
                siblingJobs={jobsResponse.items}
              />
            ))}
          </div>
        </AdminSectionCard>
      ) : null}

      <AdminSectionCard
        kicker="catalog"
        title="В каталоге"
        summary="Книги и документы, уже сохранённые в библиотеке. Они остаются после очистки истории заданий."
      >
          <div className="meta-list">
            <span>scope: {catalogSummary.scopeLabel}</span>
            <span>источников в scope {formatScanMetricValue(catalogSummary.rootsInScope)}</span>
            {catalogSummary.latestScanAt ? (
              <span>
                последний scan root:{' '}
                {formatScanProgressTimestamp(new Date(catalogSummary.latestScanAt).getTime() / 1000)}
              </span>
            ) : (
              <span>последний scan root ещё не зафиксирован</span>
            )}
          </div>

          <section className="admin-stat-grid admin-summary-grid">
            <article className="admin-stat-card">
              <span className="kicker">catalog</span>
              <strong className="admin-stat-value">
                {formatScanMetricValue(catalogSummary.entriesTotal)}
              </strong>
              <p className="card-summary">Единиц хранения в библиотеке по текущему scope.</p>
            </article>
            <article className="admin-stat-card">
              <span className="kicker">books</span>
              <strong className="admin-stat-value">
                {formatScanMetricValue(catalogSummary.booksTotal)}
              </strong>
              <p className="card-summary">Книжных карточек уже сохранено.</p>
            </article>
            <article className="admin-stat-card">
              <span className="kicker">documents</span>
              <strong className="admin-stat-value">
                {formatScanMetricValue(catalogSummary.documentsTotal)}
              </strong>
              <p className="card-summary">Документных карточек в том же каталоге.</p>
            </article>
          </section>
      </AdminSectionCard>

      <AdminSectionCard
        cardClassName="admin-filter-panel"
        kicker="filters"
        title="Фильтры заданий"
        summary="Сузьте поток по статусу или конкретному источнику, чтобы быстрее найти проблемный участок очереди."
      >
          {visibleTerminalJobs.length > 0 ? (
            <p className="muted">
              Bulk cleanup архивирует terminal jobs из стандартной истории и не трогает ingest-данные.
            </p>
          ) : null}
          <form className="search-form admin-filter-form" method="get">
            <Field>
              <FieldLabel>Статус</FieldLabel>
              <Select name="status" defaultValue={status ?? ''} className="admin-filter-control">
                <option value="">Все статусы</option>
                <option value="queued">queued</option>
                <option value="running">running</option>
                <option value="paused">paused</option>
                <option value="cancelled">cancelled</option>
                <option value="completed">completed</option>
                <option value="error">error</option>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Источник</FieldLabel>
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
            </Field>
            <FormActions>
              <Button type="submit" variant="secondary">
                Применить
              </Button>
            </FormActions>
          </form>
      </AdminSectionCard>

      <ScanJobsTable items={jobsResponse.items} storageRoots={storageRoots} />
      <AdminPagination
        total={jobsResponse.total}
        limit={jobsResponse.limit}
        offset={jobsResponse.offset}
        pathname="/admin/scan-jobs"
        currentParams={currentParams}
        label="Пагинация заданий"
        itemNounForms={['задание', 'задания', 'заданий']}
      />
    </AdminPageShell>
  );
}
