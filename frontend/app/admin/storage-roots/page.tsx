import Link from 'next/link';

import { NoticeBanner } from '@/components/admin/notice-banner';
import { StorageRootsTable } from '@/components/admin/storage-roots-table';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { listStorageRoots } from '@/lib/server/admin';
import {
  startAllEnabledScanAction,
  startScanAction,
  toggleStorageRootEnabledAction,
} from '@/app/admin/actions';

type StorageRootsPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminStorageRootsPage({ searchParams }: StorageRootsPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const created = getSingleValue(resolvedSearchParams.created);
  const error = getSingleValue(resolvedSearchParams.error);
  const updated = getSingleValue(resolvedSearchParams.updated);

  try {
    const response = await listStorageRoots();
    const enabledRoots = response.items.filter((item) => item.is_enabled).length;
    const disabledRoots = response.total - enabledRoots;
    const watchRoots = response.items.filter((item) => item.scan_mode === 'watch').length;

    return (
      <div className="stack admin-page-shell">
        <Card asChild className="stack admin-hero p-6">
          <section>
            <div className="admin-section-header">
              <div className="stack admin-hero-copy">
                <span className="kicker">storage roots</span>
                <h1 className="detail-title">Источники и точки сканирования</h1>
                <p className="card-summary admin-page-summary">
                  Управляйте подключёнными библиотечными источниками, проверяйте их режимы и быстро
                  запускайте новый scan без блуждания по служебным страницам.
                </p>
                <div className="meta-list admin-context-list">
                  <span>всего источников {response.total}</span>
                  <span>enabled {enabledRoots}</span>
                  <span>disabled {disabledRoots}</span>
                  <span>watch mode {watchRoots}</span>
                </div>
              </div>
              <div className="admin-actions-group admin-hero-actions">
                <form action={startAllEnabledScanAction}>
                  <input type="hidden" name="mode" value="incremental" />
                  <input type="hidden" name="return_path" value="/admin/storage-roots" />
                  <Button type="submit">Incremental scan всех enabled</Button>
                </form>
                <form action={startAllEnabledScanAction}>
                  <input type="hidden" name="mode" value="full" />
                  <input type="hidden" name="return_path" value="/admin/storage-roots" />
                  <Button type="submit" variant="secondary">
                    Full scan всех enabled
                  </Button>
                </form>
                <Button asChild>
                  <Link href="/admin/storage-roots/new">Добавить источник</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link href="/admin">Dashboard</Link>
                </Button>
              </div>
            </div>
          </section>
        </Card>

        <section className="admin-stat-grid admin-summary-grid">
          <article className="admin-stat-card">
            <span className="kicker">enabled</span>
            <strong className="admin-stat-value">{enabledRoots}</strong>
            <p className="card-summary">
              Источники, которые будут участвовать в следующих scan jobs.
            </p>
          </article>
          <article className="admin-stat-card">
            <span className="kicker">disabled</span>
            <strong className="admin-stat-value">{disabledRoots}</strong>
            <p className="card-summary">
              Временно отключённые источники, исключённые из массового сканирования.
            </p>
          </article>
          <article className="admin-stat-card">
            <span className="kicker">watch mode</span>
            <strong className="admin-stat-value">{watchRoots}</strong>
            <p className="card-summary">
              Источники с режимом наблюдения, где особенно важна стабильность очереди.
            </p>
          </article>
        </section>

        {updated ? (
          <NoticeBanner
            tone="success"
            title="Источник успешно обновлён"
            description="Новые настройки применены и будут использованы в следующих scan jobs."
          />
        ) : null}
        {created ? (
          <NoticeBanner
            tone="success"
            title="Источник успешно создан"
            description="Теперь можно запустить первый scan и проверить scan jobs."
          />
        ) : null}
        {error ? (
          <NoticeBanner tone="error" title="Не удалось выполнить действие" description={error} />
        ) : null}
        <StorageRootsTable
          items={response.items}
          startScanAction={startScanAction}
          toggleEnabledAction={toggleStorageRootEnabledAction}
        />
      </div>
    );
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить список storage roots.';

    return <ErrorState title="Storage roots недоступны" description={message} />;
  }
}
