import type { ContentItemDetailDto } from '@/lib/types/content-items';
import type { PersonalCopy } from '@/lib/types/personalization';
import Link from 'next/link';

import { ContentItemAiPanel } from '@/components/catalog/content-item-ai-panel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ContentItemLibraryCheckbox } from '@/components/catalog/content-item-library-checkbox';
import { getContentTypeNoun } from '@/lib/formatters/count-phrases';
import { buildContentItemReaderHref } from '@/lib/formatters/catalog-navigation';
import { buildLyceumBookHref } from '@/lib/lyceum';

type ContentItemDetailProps = {
  catalogReturnHref: string | null;
  item: ContentItemDetailDto;
  personalCopy: PersonalCopy | null;
  isAuthenticated: boolean;
};

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentItemDetailDto['content_type'], string>;

const searchScopeLabelMap: Record<ContentItemDetailDto['search_scope'], string> = {
  'catalog-metadata': 'по метаданным',
};

function getContributorLine(item: ContentItemDetailDto): string | null {
  if (item.contributors.length === 0) {
    return null;
  }

  const authors = item.contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : item.contributors;

  return visibleContributors.map((contributor) => contributor.display_name).join(', ');
}

function getNarrativeSections(
  item: ContentItemDetailDto,
): Array<{ heading: string; body: string }> {
  const sections: Array<{ heading: string; body: string }> = [];

  if (item.summary) {
    sections.push({ heading: 'Кратко', body: item.summary });
  }
  if (item.annotation) {
    sections.push({ heading: 'Аннотация', body: item.annotation });
  }
  if (item.description) {
    sections.push({ heading: 'Описание', body: item.description });
  }

  if (sections.length === 0) {
    sections.push({
      heading: 'Описание',
      body: 'Подробные метаданные для этого материала пока не подготовлены, но карточка в каталоге уже доступна.',
    });
  }

  return sections;
}

function formatFileSize(fileSizeBytes: number | null | undefined): string | null {
  if (typeof fileSizeBytes !== 'number' || !Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return null;
  }

  const kilobytes = fileSizeBytes / 1024;
  if (kilobytes < 1024) {
    return `${Math.max(1, Math.round(kilobytes)).toLocaleString('ru-RU')} КБ`;
  }

  const megabytes = kilobytes / 1024;
  if (megabytes < 1024) {
    return `${megabytes.toLocaleString('ru-RU', { maximumFractionDigits: megabytes >= 10 ? 0 : 1 })} МБ`;
  }

  const gigabytes = megabytes / 1024;
  return `${gigabytes.toLocaleString('ru-RU', { maximumFractionDigits: gigabytes >= 10 ? 0 : 1 })} ГБ`;
}

function getTechnicalDetails(item: ContentItemDetailDto): string {
  const parts = [
    typeof item.page_count === 'number' && Number.isFinite(item.page_count)
      ? `${item.page_count} стр.`
      : null,
    formatFileSize(item.file_size_bytes),
  ].filter((value): value is string => Boolean(value));

  return parts.join(' · ') || 'нет данных';
}

function formatFilesCount(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} файл`;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} файла`;
  }

  return `${count} файлов`;
}

export function ContentItemDetail({
  catalogReturnHref,
  item,
  personalCopy,
  isAuthenticated,
}: Readonly<ContentItemDetailProps>) {
  const contributorLine = getContributorLine(item);
  const narrativeSections = getNarrativeSections(item);
  const searchScopeLabel = searchScopeLabelMap[item.search_scope] ?? item.search_scope;
  const identifierLine = item.identifiers
    ?.map((identifier) => `${identifier.scheme}: ${identifier.value}`)
    .join(' · ');
  const technicalDetails = getTechnicalDetails(item);
  const seriesPositionSuffix =
    typeof item.series_position === 'number' ? ` · #${item.series_position}` : '';
  const seriesLabel = item.series_name
    ? `${item.series_name}${seriesPositionSuffix}`
    : 'Не указана';
  const contentTypeNoun = getContentTypeNoun(item.content_type, { capitalized: true });

  return (
    <Card asChild className="detail-layout detail-hero p-6">
      <section>
        <header className="detail-header detail-hero-header">
          <div className="detail-topline">
            <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
          </div>

          <h1 className="detail-title">{item.title}</h1>

          <p className="detail-summary-lead">
            {item.summary
              ? item.summary
              : `${contentTypeNoun} уже есть в библиотеке. Можно открыть карточку, перейти к чтению или посмотреть файлы.`}
          </p>

          <div className="detail-actions">
            <Button asChild>
              <Link href={buildContentItemReaderHref(item.id, catalogReturnHref)}>Читать</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href={buildLyceumBookHref({ contentItemId: item.id, title: item.title })}>
                Открыть книгу в Ликее
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="#files">К файлам</Link>
            </Button>
          </div>

          <div className="detail-fact-grid">
            <article className="detail-fact-card">
              <span className="detail-fact-label">Автор</span>
              <strong>{contributorLine ?? 'Не указан'}</strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Жанры</span>
              <strong>{item.genres.length > 0 ? item.genres.join(', ') : 'Пока не указаны'}</strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Ключевые слова</span>
              <strong>
                {item.keywords.length > 0 ? item.keywords.join(', ') : 'Пока не указаны'}
              </strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Файлы</span>
              <strong>{formatFilesCount(item.files.length)}</strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Объём</span>
              <strong>{technicalDetails}</strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Поиск в каталоге</span>
              <strong>{searchScopeLabel}</strong>
            </article>
          </div>

          <div className="detail-fact-grid">
            <article className="detail-fact-card">
              <span className="detail-fact-label">Оригинальное название</span>
              <strong>{item.original_title ?? 'Не указано'}</strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Серия</span>
              <strong>{seriesLabel}</strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Издатель / язык источника</span>
              <strong>
                {[item.publisher, item.source_language ? `ориг. ${item.source_language}` : null]
                  .filter(Boolean)
                  .join(' · ') || 'Не указано'}
              </strong>
            </article>
            <article className="detail-fact-card">
              <span className="detail-fact-label">Идентификаторы</span>
              <strong>{identifierLine || 'Не указаны'}</strong>
            </article>
            <ContentItemLibraryCheckbox
              contentItemId={item.id}
              personalCopy={personalCopy}
              isAuthenticated={isAuthenticated}
            />
          </div>
        </header>

        <div className="detail-body-sections">
          {narrativeSections.map((section) => (
            <section key={section.heading} className="detail-copy-block">
              <h2 className="detail-copy-heading">{section.heading}</h2>
              <p className="detail-copy-text">{section.body}</p>
            </section>
          ))}

          <section className="detail-copy-block">
            <h2 className="detail-copy-heading">Как работает поиск</h2>
            <p className="detail-copy-text">
              В каталоге поиск работает по метаданным книги. Поиск по содержимому доступен отдельно
              — после добавления книги в личную библиотеку.
            </p>
          </section>

          <ContentItemAiPanel contentItemId={item.id} title={item.title} />
        </div>
      </section>
    </Card>
  );
}
