import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ReaderView } from '@/components/reader/reader-view';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { InfoTip } from '@/components/ui/info-tip';
import { ApiError } from '@/lib/api/client';
import {
  buildContentItemHref,
  buildContentItemReaderHref,
  getCatalogReturnHrefFromSearchParams,
} from '@/lib/formatters/catalog-navigation';
import { getLatestReaderPreferenceSeed } from '@/lib/server/personalization';
import { getContentItemReaderForSession } from '@/lib/server/reader';
import { requireAuthenticatedUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

type ContentItemReaderPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const missingCatalogContextHint =
  'Для этой ссылки не сохранён прошлый фильтр каталога, поэтому возврат откроет общий каталог.';

export default async function ContentItemReaderPage({
  params,
  searchParams,
}: Readonly<ContentItemReaderPageProps>) {
  const { id } = await params;
  const resolvedSearchParams = (await searchParams) ?? {};
  const catalogReturnHref = getCatalogReturnHrefFromSearchParams(resolvedSearchParams);
  const rawCfi = resolvedSearchParams.cfi;
  const initialCfi =
    typeof rawCfi === 'string' && rawCfi.trim()
      ? rawCfi.trim()
      : Array.isArray(rawCfi) && typeof rawCfi[0] === 'string' && rawCfi[0].trim()
        ? rawCfi[0].trim()
        : null;
  const readerHref = buildContentItemReaderHref(id, catalogReturnHref);
  await requireAuthenticatedUser(readerHref);

  try {
    const [descriptor, preferenceSeed] = await Promise.all([
      getContentItemReaderForSession(id),
      getLatestReaderPreferenceSeed(id),
    ]);

    return (
      <div className="stack reader-page-shell">
        <div className="reader-link-row reader-page-topbar">
          <Button asChild variant="secondary">
            <Link href={buildContentItemHref(id, catalogReturnHref)}>← К карточке</Link>
          </Button>
          <div className="inline-with-info">
            <Button asChild variant="secondary">
              <Link href={catalogReturnHref ?? '/catalog'}>К каталогу</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link
                href={`/?from_reader=1&content_item_id=${id}&title=${encodeURIComponent(
                  descriptor.title,
                )}`}
              >
                Обсудить с Аристотелем
              </Link>
            </Button>
            {catalogReturnHref ? null : (
              <InfoTip
                content={missingCatalogContextHint}
                label="Контекст возврата в каталог недоступен"
              />
            )}
          </div>
        </div>
        <ReaderView
          descriptor={descriptor}
          basePath={readerHref}
          preferenceSeed={preferenceSeed}
          initialCfi={initialCfi}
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
