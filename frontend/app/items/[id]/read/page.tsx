import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ReaderView } from '@/components/reader/reader-view';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getContentItemReaderForSession } from '@/lib/server/reader';
import { requireAuthenticatedUser } from '@/lib/server/session';

type ReaderSearchParams = Record<string, string | string[] | undefined>;

type ContentItemReaderPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<ReaderSearchParams>;
};

function getSingleQueryValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseIntegerQueryValue(value: string | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function buildReaderReturnTo(id: string, chunkOffset: number, chunkLimit: number): string {
  const params = new URLSearchParams({
    chunk_offset: String(chunkOffset),
    chunk_limit: String(chunkLimit),
  });
  return `/items/${id}/read?${params.toString()}`;
}

export default async function ContentItemReaderPage({
  params,
  searchParams,
}: ContentItemReaderPageProps) {
  const [{ id }, resolvedSearchParams] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<ReaderSearchParams>({}),
  ]);

  const rawChunkOffset = getSingleQueryValue(resolvedSearchParams.chunk_offset);
  const rawChunkLimit = getSingleQueryValue(resolvedSearchParams.chunk_limit);
  const chunkOffset = parseIntegerQueryValue(rawChunkOffset, 0);
  const chunkLimit = parseIntegerQueryValue(rawChunkLimit, 20);
  await requireAuthenticatedUser(buildReaderReturnTo(id, chunkOffset, chunkLimit));

  try {
    const descriptor = await getContentItemReaderForSession(id, {
      chunkOffset,
      chunkLimit,
    });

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
          hasExplicitChunkOffset={rawChunkOffset !== undefined}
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