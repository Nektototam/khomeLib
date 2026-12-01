import { LiveScanJobsPage } from '@/components/admin/live-scan-jobs-page';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getStorageRootStats, listScanJobs, listStorageRoots } from '@/lib/server/admin';
import { requireAdminUser } from '@/lib/server/session';
import type {
  ScanJobsCatalogSummary,
  StorageRootDto,
  StorageRootStatsDto,
} from '@/lib/types/admin';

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

function buildCatalogSummary(
  storageRoots: StorageRootDto[],
  statsEntries: ReadonlyArray<readonly [string, StorageRootStatsDto]>,
  storageRootId: string | undefined,
): ScanJobsCatalogSummary {
  const statsMap = new Map(statsEntries);
  const rootsInScope = storageRootId
    ? storageRoots.filter((item) => item.id === storageRootId)
    : storageRoots;

  const latestScanAt = rootsInScope.reduce<string | null>((latestValue, root) => {
    const candidate = statsMap.get(root.id)?.last_scan_at ?? root.last_scan_at;
    if (!candidate) {
      return latestValue;
    }
    if (!latestValue) {
      return candidate;
    }
    return new Date(candidate).getTime() > new Date(latestValue).getTime()
      ? candidate
      : latestValue;
  }, null);

  const totals = rootsInScope.reduce(
    (result, root) => {
      const stats = statsMap.get(root.id);
      result.booksTotal += stats?.books_count ?? 0;
      result.documentsTotal += stats?.documents_count ?? 0;
      return result;
    },
    {
      booksTotal: 0,
      documentsTotal: 0,
    },
  );

  return {
    scopeLabel: storageRootId ? (rootsInScope[0]?.name ?? 'выбранный источник') : 'все источники',
    rootsInScope: rootsInScope.length,
    entriesTotal: totals.booksTotal + totals.documentsTotal,
    booksTotal: totals.booksTotal,
    documentsTotal: totals.documentsTotal,
    latestScanAt,
  };
}

export default async function AdminScanJobsPage({ searchParams }: ScanJobsPageProps) {
  await requireAdminUser('/admin/scan-jobs');
  const resolvedSearchParams = (await searchParams) ?? {};
  const status = getSingleValue(resolvedSearchParams.status);
  const storageRootId = getSingleValue(resolvedSearchParams.storage_root_id);
  const limit = parseInteger(getSingleValue(resolvedSearchParams.limit), 50);
  const offset = parseInteger(getSingleValue(resolvedSearchParams.offset), 0);
  const error = getSingleValue(resolvedSearchParams.error);
  const deleted = getSingleValue(resolvedSearchParams.deleted);
  const bulkDeleted = getSingleValue(resolvedSearchParams.bulk_deleted);
  const archivedCount = getSingleValue(resolvedSearchParams.archived_count);
  const pauseRequested = getSingleValue(resolvedSearchParams.pause_requested);
  const cancelRequested = getSingleValue(resolvedSearchParams.cancel_requested);
  const resumed = getSingleValue(resolvedSearchParams.resumed);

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
    const rootsInScope = storageRootId
      ? storageRootsResponse.items.filter((item) => item.id === storageRootId)
      : storageRootsResponse.items;
    const statsEntries = await Promise.all(
      rootsInScope.map(async (root) => [root.id, await getStorageRootStats(root.id)] as const),
    );
    const catalogSummary = buildCatalogSummary(
      storageRootsResponse.items,
      statsEntries,
      storageRootId,
    );

    return (
      <LiveScanJobsPage
        initialJobsResponse={jobsResponse}
        storageRoots={storageRootsResponse.items}
        catalogSummary={catalogSummary}
        status={status}
        storageRootId={storageRootId}
        limit={limit}
        offset={offset}
        error={error}
        deleted={deleted}
        bulkDeleted={bulkDeleted}
        archivedCount={archivedCount}
        pauseRequested={pauseRequested}
        cancelRequested={cancelRequested}
        resumed={resumed}
        currentParams={resolvedSearchParams}
      />
    );
  } catch (error) {
    const message = error instanceof ApiError ? error.message : 'Не удалось загрузить scan jobs.';

    return <ErrorState title="Задания недоступны" description={message} />;
  }
}
