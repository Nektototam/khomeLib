import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ContentItemDetail } from '@/components/catalog/content-item-detail';
import { ContentItemFiles } from '@/components/catalog/content-item-files';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { InfoTip } from '@/components/ui/info-tip';
import { getContentItemDetail, getContentItemFiles } from '@/lib/api/content-items';
import { ApiError, getBrowserApiBaseUrl } from '@/lib/api/client';
import { getCatalogReturnHrefFromSearchParams } from '@/lib/formatters/catalog-navigation';
import { getPersonalCopy } from '@/lib/server/personalization';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

type ContentItemPageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const missingCatalogContextHint =
  'Для этой ссылки не сохранён прошлый фильтр каталога, поэтому возврат откроет общий каталог.';

export default async function ContentItemPage({
  params,
  searchParams,
}: Readonly<ContentItemPageProps>) {
  const { id } = await params;
  const resolvedSearchParams = (await searchParams) ?? {};
  const explicitCatalogReturnHref = getCatalogReturnHrefFromSearchParams(resolvedSearchParams);
  const catalogReturnHref = explicitCatalogReturnHref ?? '/catalog';
  const apiBaseUrl = getBrowserApiBaseUrl();
  const currentUser = await getCurrentSessionUser();

  try {
    const detail = await getContentItemDetail(id);
    const [filesResult, personalCopyResult] = await Promise.allSettled([
      getContentItemFiles(id),
      currentUser ? getPersonalCopy(id) : Promise.resolve(null),
    ]);

    const files = filesResult.status === 'fulfilled' ? filesResult.value : detail.files;
    const personalCopy =
      personalCopyResult.status === 'fulfilled' ? personalCopyResult.value : null;

    return (
      <div className="stack detail-page-shell">
        <div className="detail-page-topbar">
          <div className="inline-with-info">
            <Button asChild variant="secondary">
              <Link href={catalogReturnHref}>← К каталогу</Link>
            </Button>
            {explicitCatalogReturnHref ? null : (
              <InfoTip
                content={missingCatalogContextHint}
                label="Контекст возврата в каталог недоступен"
              />
            )}
          </div>
        </div>
        <ContentItemDetail
          catalogReturnHref={catalogReturnHref}
          item={detail}
          personalCopy={personalCopy}
          isAuthenticated={Boolean(currentUser)}
        />
        <ContentItemFiles files={files} apiBaseUrl={apiBaseUrl} />
      </div>
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }

    return (
      <ErrorState
        title="Не удалось загрузить карточку"
        description={
          error instanceof Error
            ? error.message
            : 'Произошла ошибка при загрузке карточки материала.'
        }
      />
    );
  }
}
