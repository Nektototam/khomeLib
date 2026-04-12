import Link from 'next/link';

import type {
  ContentItemCardDto,
  ContentItemDetailDto,
  TextStatusDto,
} from '@/lib/types/content-items';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { getContentTypeNoun } from '@/lib/formatters/count-phrases';
import {
  formatTextReadinessDetails,
  getCatalogPreviewReadiness,
} from '@/lib/formatters/catalog-readiness';

type CatalogPreviewPaneProps = {
  selectedItem: ContentItemCardDto | null;
  detail: ContentItemDetailDto | null;
  textStatus: TextStatusDto | null;
  previewErrorMessage?: string | null;
  closeHref?: string;
};

function getContributorLine(item: ContentItemDetailDto | null): string | null {
  if (!item || item.contributors.length === 0) {
    return null;
  }

  const authors = item.contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : item.contributors;

  return visibleContributors.map((contributor) => contributor.display_name).join(', ');
}

function getPreviewCopy(
  detail: ContentItemDetailDto | null,
  fallback: ContentItemCardDto | null,
): string {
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

  const contentType = detail?.content_type ?? fallback?.content_type ?? 'book';
  return `${getContentTypeNoun(contentType, { capitalized: true })} уже в каталоге, но подробного описания пока немного.`;
}

function buildBibliographicFacts(
  detail: ContentItemDetailDto | null,
  fallback: ContentItemCardDto | null,
): string[] {
  const facts = [
    detail?.original_title ?? fallback?.original_title ?? null,
    detail?.publisher ?? null,
    detail?.source_language ? `язык оригинала: ${detail.source_language}` : null,
    detail?.raw_publication_date ? `дата: ${detail.raw_publication_date}` : null,
  ];

  return facts.filter((value): value is string => Boolean(value));
}

export function CatalogPreviewPane({
  selectedItem,
  detail,
  textStatus,
  previewErrorMessage,
  closeHref,
}: Readonly<CatalogPreviewPaneProps>) {
  if (!selectedItem) {
    return (
      <Card asChild className="explorer-preview stack p-6">
        <aside>
          <div className="explorer-preview-toolbar">
            <span className="kicker">быстрый просмотр</span>
            {closeHref ? (
              <Button asChild variant="secondary">
                <Link href={closeHref}>Закрыть просмотр</Link>
              </Button>
            ) : null}
          </div>
          <h2 className="card-title explorer-section-title">
            Выберите материал для быстрого просмотра
          </h2>
          <p className="card-summary">
            Список остаётся в центре внимания, а справа показывается только выбранный материал и
            основные действия по ней.
          </p>
        </aside>
      </Card>
    );
  }

  const contributorLine = getContributorLine(detail);
  const title = detail?.title ?? selectedItem.title;
  const previewCopy = getPreviewCopy(detail, selectedItem);
  const readiness = getCatalogPreviewReadiness(textStatus, selectedItem);
  const bibliographicFacts = buildBibliographicFacts(detail, selectedItem);

  return (
    <Card asChild className="explorer-preview stack p-6">
      <aside>
        <div className="stack compact-gap">
          <div className="explorer-preview-toolbar">
            <span className="kicker">быстрый просмотр</span>
            {closeHref ? (
              <Button asChild variant="secondary">
                <Link href={closeHref}>Закрыть просмотр</Link>
              </Button>
            ) : null}
          </div>
          <div className="inline-with-info">
            <h2 className="card-title explorer-section-title">Быстрый просмотр</h2>
            <InfoTip
              content="Здесь можно быстро проверить материал, не уходя со страницы результатов."
              label="Подробнее о быстром просмотре"
            />
          </div>
        </div>

        <div className="stack compact-gap explorer-preview-header">
          <h3 className="detail-title explorer-preview-title">{title}</h3>
          <p className="card-summary explorer-preview-copy">{previewCopy}</p>
        </div>

        <div className="explorer-preview-meta">
          <article className="explorer-preview-stat">
            <span className="detail-fact-label">Тип</span>
            <strong>{selectedItem.content_type === 'book' ? 'Книга' : 'Документ'}</strong>
          </article>
          <article className="explorer-preview-stat">
            <span className="detail-fact-label">Авторы и роли</span>
            <strong>{contributorLine ?? 'Не указан'}</strong>
          </article>
          {readiness ? (
            <article className="explorer-preview-stat">
              <span className="detail-fact-label">Режим чтения</span>
              <div className="inline-with-info">
                <strong>{readiness.label}</strong>
                <InfoTip content={readiness.description} label="Подробнее о режиме чтения" />
              </div>
            </article>
          ) : null}
          <article className="explorer-preview-stat">
            <span className="detail-fact-label">Текст</span>
            <div className="inline-with-info">
              <strong>{formatTextReadinessDetails(textStatus)}</strong>
              <InfoTip
                content={
                  textStatus
                    ? 'Показываем текущую готовность текста и способ извлечения.'
                    : 'Детали появятся после загрузки расширенного статуса.'
                }
                label="Подробнее о состоянии текста"
              />
            </div>
          </article>
        </div>

        {detail?.genres?.length ? (
          <div className="stack compact-gap">
            <span className="detail-fact-label">Жанры</span>
            <p className="card-summary">{detail.genres.join(', ')}</p>
          </div>
        ) : null}

        {detail?.keywords?.length ? (
          <div className="stack compact-gap">
            <span className="detail-fact-label">Ключевые слова</span>
            <p className="card-summary">{detail.keywords.join(', ')}</p>
          </div>
        ) : null}

        {detail?.identifiers?.length ? (
          <div className="stack compact-gap">
            <span className="detail-fact-label">Идентификаторы</span>
            <p className="card-summary">
              {detail.identifiers.map((item) => `${item.scheme}: ${item.value}`).join(' · ')}
            </p>
          </div>
        ) : null}

        {bibliographicFacts.length ? (
          <div className="stack compact-gap">
            <span className="detail-fact-label">Библиография</span>
            <p className="card-summary">{bibliographicFacts.join(' · ')}</p>
          </div>
        ) : null}

        {previewErrorMessage ? <p className="muted">{previewErrorMessage}</p> : null}

        <div className="inline-with-info explorer-preview-search-note">
          <span className="detail-fact-label">Поиск</span>
          <InfoTip
            content="В общем каталоге поиск идёт по названию, автору и другим библиотечным полям. Для поиска внутри текста используйте свою библиотеку."
            label="Подробнее о поиске в каталоге"
          />
        </div>

        <div className="explorer-preview-actions">
          <Button asChild>
            <Link href={`/items/${selectedItem.id}`}>Открыть карточку</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={`/items/${selectedItem.id}/read`}>Читать</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/me/search">Искать по моей библиотеке</Link>
          </Button>
        </div>
      </aside>
    </Card>
  );
}
