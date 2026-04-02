import { AdminPagination } from '@/components/admin/admin-pagination';
import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { IngestEventsTable } from '@/components/admin/ingest-events-table';
import { ErrorState } from '@/components/ui/error-state';
import { listIngestEvents } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/client';

type IngestEventsPageProps = {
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

export default async function AdminIngestEventsPage({ searchParams }: IngestEventsPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const status = getSingleValue(resolvedSearchParams.status);
  const contentFileId = getSingleValue(resolvedSearchParams.content_file_id);
  const limit = parseInteger(getSingleValue(resolvedSearchParams.limit), 20);
  const offset = parseInteger(getSingleValue(resolvedSearchParams.offset), 0);

  try {
    const response = await listIngestEvents({
      status,
      contentFileId,
      limit,
      offset,
    });

    return (
      <div className="stack">
        <AutoRefreshControl
          defaultEnabled={status === 'error'}
          intervalSeconds={12}
          label="Live ingest events"
        />
        <section className="panel panel-content stack">
          <div className="admin-section-header">
            <div className="stack compact-gap">
              <span className="kicker">filters</span>
              <h2 className="detail-title">Фильтры ingest events</h2>
            </div>
          </div>
          <form className="search-form admin-filter-form" method="get">
            <select className="search-input" name="status" defaultValue={status ?? ''}>
              <option value="">Все статусы</option>
              <option value="pending">pending</option>
              <option value="completed">completed</option>
              <option value="error">error</option>
            </select>
            <input
              className="search-input"
              type="text"
              name="content_file_id"
              defaultValue={contentFileId ?? ''}
              placeholder="content_file_id"
            />
            <button type="submit" className="button secondary">Применить</button>
          </form>
        </section>

        <IngestEventsTable items={response.items} />
        <AdminPagination
          total={response.total}
          limit={response.limit}
          offset={response.offset}
          pathname="/admin/ingest-events"
          currentParams={resolvedSearchParams}
          label="Пагинация ingest events"
        />
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить ingest events.';

    return <ErrorState title="Ingest events недоступны" description={message} />;
  }
}