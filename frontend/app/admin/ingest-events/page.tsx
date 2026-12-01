import { LiveIngestEventsPage } from '@/components/admin/live-ingest-events-page';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { listIngestEvents } from '@/lib/server/admin';
import { requireAdminUser } from '@/lib/server/session';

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
  await requireAdminUser('/admin/ingest-events');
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
      <LiveIngestEventsPage
        initialResponse={response}
        status={status}
        contentFileId={contentFileId}
        limit={limit}
        offset={offset}
        currentParams={resolvedSearchParams}
      />
    );
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить ingest events.';

    return <ErrorState title="Журнал недоступен" description={message} />;
  }
}
