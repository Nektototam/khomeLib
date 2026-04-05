import type { ContentItemDetailDto } from '@/lib/types/content-items';
import Link from 'next/link';

import { Button } from '@/components/ui/button';

type ContentItemDetailProps = {
  item: ContentItemDetailDto;
};

const contentTypeLabelMap = {
  book: 'Книга',
  document: 'Документ',
} satisfies Record<ContentItemDetailDto['content_type'], string>;

const metadataQualityLabelMap: Record<string, string> = {
  raw: 'Базовые метаданные',
  normalized: 'Нормализованные метаданные',
  verified: 'Проверенные метаданные',
};

function getContributorLine(item: ContentItemDetailDto): string | null {
  if (item.contributors.length === 0) {
    return null;
  }

  const authors = item.contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : item.contributors;

  return visibleContributors.map((contributor) => contributor.display_name).join(', ');
}

function getNarrativeSections(item: ContentItemDetailDto): Array<{ heading: string; body: string }> {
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
      body: 'Подробные метаданные для этого материала пока не подготовлены, но запись уже доступна в каталоге.',
    });
  }

  return sections;
}

export function ContentItemDetail({ item }: ContentItemDetailProps) {
  const contributorLine = getContributorLine(item);
  const narrativeSections = getNarrativeSections(item);
  const metadataQualityLabel = metadataQualityLabelMap[item.metadata_quality] ?? item.metadata_quality;
  const identifierLine = item.identifiers?.map((identifier) => `${identifier.scheme}: ${identifier.value}`).join(' · ');

  return (
    <section className="panel panel-content detail-layout detail-hero">
      <header className="detail-header detail-hero-header">
        <div className="detail-topline">
          <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
          <span className="status-pill info">{metadataQualityLabel}</span>
        </div>

        <h1 className="detail-title">{item.title}</h1>

        <p className="detail-summary-lead">
          {item.summary
            ? item.summary
            : 'Материал уже доступен в локальном каталоге и готов для дальнейшего просмотра, скачивания и reader-сценариев.'}
        </p>

        <div className="detail-actions">
          <Button asChild>
            <Link href={`/items/${item.id}/read`}>Читать</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="#files">К файлам</Link>
          </Button>
        </div>

        <div className="detail-fact-grid">
          <article className="detail-fact-card">
            <span className="detail-fact-label">Автор / contributor</span>
            <strong>{contributorLine ?? 'Не указан'}</strong>
          </article>
          <article className="detail-fact-card">
            <span className="detail-fact-label">Жанры</span>
            <strong>{item.genres.length > 0 ? item.genres.join(', ') : 'Пока не указаны'}</strong>
          </article>
          <article className="detail-fact-card">
            <span className="detail-fact-label">Ключевые слова</span>
            <strong>{item.keywords.length > 0 ? item.keywords.join(', ') : 'Пока не указаны'}</strong>
          </article>
          <article className="detail-fact-card">
            <span className="detail-fact-label">Файлы</span>
            <strong>{item.files.length} доступно в карточке</strong>
          </article>
          <article className="detail-fact-card">
            <span className="detail-fact-label">Поисковый scope</span>
            <strong>{item.search_scope}</strong>
          </article>
        </div>

        <div className="detail-fact-grid">
          <article className="detail-fact-card">
            <span className="detail-fact-label">Оригинальное название</span>
            <strong>{item.original_title ?? 'Не указано'}</strong>
          </article>
          <article className="detail-fact-card">
            <span className="detail-fact-label">Серия</span>
            <strong>
              {item.series_name
                ? `${item.series_name}${typeof item.series_position === 'number' ? ` · #${item.series_position}` : ''}`
                : 'Не указана'}
            </strong>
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
          <h2 className="detail-copy-heading">Граница режимов поиска</h2>
          <p className="detail-copy-text">
            Эта карточка и каталог ищут материал только по bibliographic metadata. Полнотекстовый
            поиск доступен отдельно — после добавления книги в личную библиотеку.
          </p>
        </section>
      </div>
    </section>
  );
}
