import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ContentItemDetail } from '@/components/catalog/content-item-detail';
import { ContentItemFiles } from '@/components/catalog/content-item-files';
import { ContentItemTextStatus } from '@/components/catalog/content-item-text-status';
import { ErrorState } from '@/components/ui/error-state';
import {
  getContentItemDetail,
  getContentItemFiles,
  getContentItemTextStatus,
} from '@/lib/api/content-items';
import { ApiError, getApiBaseUrl } from '@/lib/api/client';

type ContentItemPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ContentItemPage({ params }: ContentItemPageProps) {
  const { id } = await params;
  const apiBaseUrl = getApiBaseUrl();

  try {
    const detail = await getContentItemDetail(id);
    const [filesResult, textStatusResult] = await Promise.allSettled([
      getContentItemFiles(id),
      getContentItemTextStatus(id),
    ]);

    const files = filesResult.status === 'fulfilled' ? filesResult.value : detail.files;
    const textStatus = textStatusResult.status === 'fulfilled' ? textStatusResult.value : null;

    return (
      <div className="stack">
        <div>
          <Link href="/" className="link-button secondary">
            ← К каталогу
          </Link>
        </div>
        <ContentItemDetail item={detail} />
        <ContentItemFiles files={files} apiBaseUrl={apiBaseUrl} />
        {textStatus ? (
          <ContentItemTextStatus textStatus={textStatus} />
        ) : (
          <ErrorState
            title="Не удалось получить text readiness"
            description="Детальная информация о текстовом слое временно недоступна, но карточка материала загружена."
          />
        )}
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