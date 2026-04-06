import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ReaderView } from '@/components/reader/reader-view';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getContentItemReaderForSession } from '@/lib/server/reader';
import { requireAuthenticatedUser } from '@/lib/server/session';

type ContentItemReaderPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ContentItemReaderPage({
  params,
}: ContentItemReaderPageProps) {
  const { id } = await params;
  await requireAuthenticatedUser(`/items/${id}/read`);

  try {
    const descriptor = await getContentItemReaderForSession(id);

    return (
      <div className="stack reader-page-shell">
        <div className="reader-link-row reader-page-topbar">
          <Button asChild variant="secondary">
            <Link href={`/items/${id}`}>← К карточке</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/catalog">К каталогу</Link>
          </Button>
        </div>
        <ReaderView
          descriptor={descriptor}
          basePath={`/items/${id}/read`}
        />
      </div>
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }

    return (
      <ErrorState
        title="Не удалось открыть reader"
        description={
          error instanceof Error
            ? error.message
            : 'Произошла ошибка при загрузке reader-представления.'
        }
      />
    );
  }
}