import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ContentItemDetail } from '@/components/catalog/content-item-detail';
import { ContentItemFiles } from '@/components/catalog/content-item-files';
import { ContentItemTextStatus } from '@/components/catalog/content-item-text-status';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import {
  getContentItemDetail,
  getContentItemFiles,
  getContentItemTextStatus,
} from '@/lib/api/content-items';
import { ApiError, getApiBaseUrl } from '@/lib/api/client';
import { getPersonalCopy } from '@/lib/server/personalization';
import { getCurrentSessionUser } from '@/lib/server/session';

type ContentItemPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ContentItemPage({ params }: ContentItemPageProps) {
  const { id } = await params;
  const apiBaseUrl = getApiBaseUrl();
  const currentUser = await getCurrentSessionUser();

  try {
    const detail = await getContentItemDetail(id);
    const [filesResult, textStatusResult, personalCopyResult] = await Promise.allSettled([
      getContentItemFiles(id),
      getContentItemTextStatus(id),
      currentUser ? getPersonalCopy(id) : Promise.resolve(null),
    ]);

    const files = filesResult.status === 'fulfilled' ? filesResult.value : detail.files;
    const textStatus = textStatusResult.status === 'fulfilled' ? textStatusResult.value : null;
    const personalCopy = personalCopyResult.status === 'fulfilled' ? personalCopyResult.value : null;

    return (
      <div className="stack detail-page-shell">
        <div className="detail-page-topbar">
          <Button asChild variant="secondary">
            <Link href="/catalog">← К каталогу</Link>
          </Button>
        </div>
        <section className="detail-overview-grid">
          <ContentItemDetail item={detail} />
          {textStatus ? (
            <ContentItemTextStatus
              textStatus={textStatus}
              contentItemId={id}
              personalCopy={personalCopy}
              isAuthenticated={Boolean(currentUser)}
            />
          ) : (
            <ErrorState
              title="Не удалось получить состояние текста"
              description="Карточка материала загружена, но слой готовности reader / AI сейчас временно недоступен."
            />
          )}
        </section>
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