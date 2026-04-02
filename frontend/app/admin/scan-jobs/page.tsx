import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { AdminPagination } from '@/components/admin/admin-pagination';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { ScanJobsTable } from '@/components/admin/scan-jobs-table';
import { ErrorState } from '@/components/ui/error-state';
import { listScanJobs, listStorageRoots } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/client';

type ScanJobsPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export default async function AdminScanJobsPage({ searchParams }: ScanJobsPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const status = getSingleValue(resolvedSearchParams.status);
  const storageRootId = getSingleValue(resolvedSearchParams.storage_root_id);
  const limit = parseInteger(getSingleValue(resolvedSearchParams.limit), 50);
  const offset = parseInteger(getSingleValue(resolvedSearchParams.offset), 0);
  const error = getSingleValue(resolvedSearchParams.error);

  try {
    const [jobsResponse, storageRootsResponse] = await Promise.all([
      listScanJobs({
        status,
        storageRootId,
        limit,
        offset,
      }),
      listStorageRoots(),
    ]);

    return (
      <div className="stack">
        <AutoRefreshControl
          defaultEnabled={status === 'running' || status === 'queued' || status === undefined}
          intervalSeconds={8}
          label="Live scan jobs"
        />
        {error ? (
          <NoticeBanner tone="error" title="Не удалось выполнить действие" description={error} />
        ) : null}

        <section className="panel panel-content stack">
          <div className="admin-section-header">
            <div className="stack compact-gap">
              <span className="kicker">filters</span>
              <h2 className="detail-title">Фильтры scan jobs</h2>
            </div>
          </div>

          <form className="search-form admin-filter-form" method="get">
            <select className="search-input" name="status" defaultValue={status ?? ''}>
              <option value="">Все статусы</option>
              <option value="queued">queued</option>
              <option value="running">running</option>
              <option value="completed">completed</option>
              <option value="error">error</option>
            </select>
            <select
              className="search-input"
              name="storage_root_id"
              defaultValue={storageRootId ?? ''}
            >
              <option value="">Все источники</option>
              {storageRootsResponse.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <button type="submit" className="button secondary">
              Применить
            </button>
          </form>
        </section>

        <ScanJobsTable items={jobsResponse.items} storageRoots={storageRootsResponse.items} />
        <AdminPagination
          total={jobsResponse.total}
          limit={jobsResponse.limit}
          offset={jobsResponse.offset}
          pathname="/admin/scan-jobs"
          currentParams={resolvedSearchParams}
          label="Пагинация scan jobs"
        />
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить scan jobs.';

    return <ErrorState title="Scan jobs недоступны" description={message} />;
  }
}
