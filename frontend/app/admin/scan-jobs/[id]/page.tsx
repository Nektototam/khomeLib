import { LiveScanJobDetail } from '@/components/admin/live-scan-job-detail';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getScanJob, listStorageRoots } from '@/lib/server/admin';
import { requireAdminUser } from '@/lib/server/session';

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
  await requireAdminUser(`/admin/scan-jobs/${id}`);
  const queued = getSingleValue(resolvedSearchParams.queued);
  const resumed = getSingleValue(resolvedSearchParams.resumed);
  const pauseRequested = getSingleValue(resolvedSearchParams.pause_requested);
  const cancelRequested = getSingleValue(resolvedSearchParams.cancel_requested);
  const error = getSingleValue(resolvedSearchParams.error);

  try {
    const [job, storageRootsResponse] = await Promise.all([getScanJob(id), listStorageRoots()]);

    return (
      <LiveScanJobDetail
        initialJob={job}
        storageRoots={storageRootsResponse.items}
        queued={queued}
        resumed={resumed}
        pauseRequested={pauseRequested}
        cancelRequested={cancelRequested}
        error={error}
      />
    );
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить детали scan job.';

    return <ErrorState title="Детали scan job недоступны" description={message} />;
  }
}
