import Link from 'next/link';

import { createStorageRootAction } from '@/app/admin/actions';
import { StorageRootForm } from '@/components/admin/storage-root-form';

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
    <div className="stack">
      <div>
        <Link href="/admin/storage-roots" className="link-button secondary">
          ← К списку источников
        </Link>
      </div>
      <StorageRootForm action={createStorageRootAction} errorMessage={errorMessage} />
    </div>
  );
}
