import Link from 'next/link';

import { createStorageRootAction } from '@/app/admin/actions';
import { StorageRootForm } from '@/components/admin/storage-root-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type StorageRootNewPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminStorageRootNewPage({ searchParams }: StorageRootNewPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const errorMessage = getSingleValue(resolvedSearchParams.error) ?? null;

  return (
    <div className="stack admin-page-shell">
      <Card asChild className="stack admin-hero p-6">
        <section>
          <div className="admin-section-header">
            <div className="stack admin-hero-copy">
              <span className="kicker">new storage root</span>
              <h1 className="detail-title">Подключить новый источник</h1>
              <p className="card-summary admin-page-summary">
                Добавьте новый NAS share, локальную папку или каталог документов, чтобы включить его
                в следующий ingest-цикл и операторские сценарии библиотеки.
              </p>
              <div className="meta-list admin-context-list">
                <span>поддерживаются nas, local, external, documents</span>
                <span>scan mode настраивается сразу</span>
                <span>priority влияет на порядок обработки</span>
              </div>
            </div>
          </div>
        </section>
      </Card>

      <div className="admin-page-actions">
        <Button asChild variant="secondary">
          <Link href="/admin/storage-roots">← К списку источников</Link>
        </Button>
      </div>
      <StorageRootForm action={createStorageRootAction} errorMessage={errorMessage} />
    </div>
  );
}
