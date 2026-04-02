import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ReaderView } from '@/components/reader/reader-view';
import { ErrorState } from '@/components/ui/error-state';
import { getContentItemReader } from '@/lib/api/reader';
import { ApiError } from '@/lib/api/client';

type ContentItemReaderPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ContentItemReaderPage({ params }: ContentItemReaderPageProps) {
  const { id } = await params;

  try {
    const descriptor = await getContentItemReader(id);

    return (
      <div className="stack">
        <div className="reader-link-row">
          <Link href={`/items/${id}`} className="link-button secondary">
            ← К карточке
          </Link>
          <Link href="/" className="link-button secondary">
            К каталогу
          </Link>
        </div>
        <ReaderView descriptor={descriptor} />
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