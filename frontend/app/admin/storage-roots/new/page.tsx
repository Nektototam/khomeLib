import Link from 'next/link';

import { createStorageRootAction } from '@/app/admin/actions';
import { AdminPageActions, AdminPageHero, AdminPageShell } from '@/components/admin/admin-shell';
import { StorageRootForm } from '@/components/admin/storage-root-form';
import { Button } from '@/components/ui/button';
import { requireAdminUser } from '@/lib/server/session';

type StorageRootNewPageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

function getSingleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AdminStorageRootNewPage({ searchParams }: StorageRootNewPageProps) {
  await requireAdminUser('/admin/storage-roots/new');
  const resolvedSearchParams = (await searchParams) ?? {};
  const errorMessage = getSingleValue(resolvedSearchParams.error) ?? null;

  return (
    <AdminPageShell>
      <AdminPageHero
        kicker="new storage root"
        title="Подключить новый источник"
        summary="Добавьте новый NAS share, локальную папку или каталог документов, чтобы включить его в следующий ingest-цикл и операторские сценарии библиотеки."
        meta={
          <>
            <span>поддерживаются nas, local, external, documents</span>
            <span>scan mode настраивается сразу</span>
            <span>priority влияет на порядок обработки</span>
          </>
        }
      />

      <AdminPageActions>
        <Button asChild variant="secondary">
          <Link href="/admin/storage-roots">← К списку источников</Link>
        </Button>
      </AdminPageActions>
      <StorageRootForm action={createStorageRootAction} errorMessage={errorMessage} />
    </AdminPageShell>
  );
}
