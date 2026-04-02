import { AutoRefreshControl } from '@/components/admin/auto-refresh-control';
import { NoticeBanner } from '@/components/admin/notice-banner';
import { ScanJobDetail } from '@/components/admin/scan-job-detail';
import { ErrorState } from '@/components/ui/error-state';
import { getScanJob, listStorageRoots } from '@/lib/api/admin';
import { ApiError } from '@/lib/api/client';

type ScanJobDetailPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminScanJobDetailPage({
  params,
  searchParams,
}: ScanJobDetailPageProps) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<Record<string, string | string[] | undefined>>({}),
  ]);
  const queued = getSingleValue(resolvedSearchParams.queued);

  try {
    const [job, storageRootsResponse] = await Promise.all([
      getScanJob(id),
      listStorageRoots(),
    ]);
    const storageRoot = storageRootsResponse.items.find((item) => item.id === job.storage_root_id) ?? null;

    return (
      <div className="stack">
        <AutoRefreshControl
          defaultEnabled={job.status === 'queued' || job.status === 'running'}
          intervalSeconds={6}
          label="Live scan job"
        />
        {queued ? (
          <NoticeBanner
            tone="success"
            title="Scan job поставлен в очередь"
            description="Worker подхватит задачу и обновит статистику после начала обработки."
          />
        ) : null}
        {job.status === 'queued' || job.status === 'running' ? (
          <NoticeBanner
            tone="info"
            title="Job ещё выполняется"
            description="Страница настроена на автообновление, чтобы статус и статистика подтягивались без ручного refresh."
          />
        ) : null}
        <ScanJobDetail job={job} storageRoot={storageRoot} />
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить детали scan job.';

    return <ErrorState title="Детали scan job недоступны" description={message} />;
  }
}
