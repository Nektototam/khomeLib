import { LiveAdminDashboard } from '@/components/admin/live-admin-dashboard';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { listIngestEvents, listScanJobs, listStorageRoots } from '@/lib/server/admin';
import { requireAdminUser } from '@/lib/server/session';

export default async function AdminIndexPage() {
  await requireAdminUser('/admin');
  try {
    const [storageRoots, scanJobs, ingestEvents] = await Promise.all([
      listStorageRoots({ limit: 100 }),
      listScanJobs({ limit: 5 }),
      listIngestEvents({ limit: 5 }),
    ]);

    return <LiveAdminDashboard initialData={{ storageRoots, scanJobs, ingestEvents }} />;
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить операторский dashboard.';

    return <ErrorState title="Панель недоступна" description={message} />;
  }
}
