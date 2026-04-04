import Link from 'next/link';

import type {
  ContentItemCardDto,
  ContentItemDetailDto,
  TextStatusDto,
} from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';

type CatalogPreviewPaneProps = {
  selectedItem: ContentItemCardDto | null;
  detail: ContentItemDetailDto | null;
  textStatus: TextStatusDto | null;
  previewErrorMessage?: string | null;
};

const metadataQualityLabelMap: Record<string, string> = {
  raw: 'Базовые метаданные',
  normalized: 'Нормализованные метаданные',
  verified: 'Проверенные метаданные',
};

function getContributorLine(item: ContentItemDetailDto | null): string | null {
  if (!item || item.contributors.length === 0) {
    return null;
  }

  const authors = item.contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : item.contributors;

  return visibleContributors.map((contributor) => contributor.display_name).join(', ');
}

function getPreviewCopy(detail: ContentItemDetailDto | null, fallback: ContentItemCardDto | null): string {
  if (detail?.annotation) {
    return detail.annotation;
  }
  if (detail?.description) {
    return detail.description;
  }
  if (detail?.summary) {
    return detail.summary;
  }
  if (fallback?.summary) {
    return fallback.summary;
  }

  return 'Выбранная запись доступна в корпусе, но подробный preview пока ограничен только базовыми метаданными.';
}

function getReadinessLabel(textStatus: TextStatusDto | null, fallback: ContentItemCardDto | null): string {
  if (textStatus) {
    if (textStatus.embedding_status === 'ready') {
      return 'Текст готов';
    }
    if (textStatus.embedding_status === 'pending') {
      return 'Текст готовится';
    }
    if (textStatus.embedding_status === 'partial') {
      return 'Текст готов частично';
    }
    if (textStatus.embedding_status === 'error') {
      return 'Есть проблема с текстовым слоем';
    }

    return 'Текст ещё не извлечён';
  }

  return fallback?.has_text ? 'Готово к чтению и AI' : 'Текст ещё готовится';
}

export function CatalogPreviewPane({
  selectedItem,
  detail,
  textStatus,
  previewErrorMessage,
}: CatalogPreviewPaneProps) {
  if (!selectedItem) {
    return (
      <aside className="panel panel-content explorer-preview stack">
        <span className="kicker">preview</span>
        <h2 className="card-title explorer-section-title">Выберите запись</h2>
        <p className="card-summary">
          Клик по заголовку в центральной выдаче открывает быстрый preview без ухода со страницы.
        </p>
      </aside>
    );
  }

  const contributorLine = getContributorLine(detail);
  const title = detail?.title ?? selectedItem.title;
  const qualityLabel = detail
    ? (metadataQualityLabelMap[detail.metadata_quality] ?? detail.metadata_quality)
    : (metadataQualityLabelMap[selectedItem.metadata_quality] ?? selectedItem.metadata_quality);
  const previewCopy = getPreviewCopy(detail, selectedItem);
  const readinessLabel = getReadinessLabel(textStatus, selectedItem);

  return (
    <aside className="panel panel-content explorer-preview stack">
      <div className="stack compact-gap">
        <span className="kicker">preview</span>
        <h2 className="card-title explorer-section-title">Быстрый просмотр</h2>
        <p className="card-summary">
          Правая панель показывает выбранную запись, чтобы не открывать новую страницу на каждый просмотр.
        </p>
      </div>

      <div className="stack compact-gap explorer-preview-header">
        <span className="status-pill info">{qualityLabel}</span>
        <h3 className="detail-title explorer-preview-title">{title}</h3>
        <p className="card-summary explorer-preview-copy">{previewCopy}</p>
      </div>

      <div className="explorer-preview-meta">
        <article className="explorer-preview-stat">
          <span className="detail-fact-label">Тип</span>
          <strong>{selectedItem.content_type === 'book' ? 'Книга' : 'Документ'}</strong>
        </article>
        <article className="explorer-preview-stat">
          <span className="detail-fact-label">Contributor</span>
          <strong>{contributorLine ?? 'Не указан'}</strong>
        </article>
        <article className="explorer-preview-stat">
          <span className="detail-fact-label">Готовность</span>
          <strong>{readinessLabel}</strong>
        </article>
        <article className="explorer-preview-stat">
          <span className="detail-fact-label">Чанки</span>
          <strong>{textStatus ? textStatus.chunk_count : '—'}</strong>
        </article>
      </div>

      {detail?.genres.length ? (
        <div className="stack compact-gap">
          <span className="detail-fact-label">Жанры</span>
          <p className="card-summary">{detail.genres.join(', ')}</p>
        </div>
      ) : null}

      {detail?.tags.length ? (
        <div className="stack compact-gap">
          <span className="detail-fact-label">Теги</span>
          <p className="card-summary">{detail.tags.join(', ')}</p>
        </div>
      ) : null}

      {previewErrorMessage ? <p className="muted">{previewErrorMessage}</p> : null}

      <div className="explorer-preview-actions">
        <Button asChild>
          <Link href={`/items/${selectedItem.id}`}>Открыть карточку</Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href={`/items/${selectedItem.id}/read`}>Читать</Link>
        </Button>
      </div>
    </aside>
  );
}
