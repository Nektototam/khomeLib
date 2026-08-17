import type { ContentItemDetailDto } from '@/lib/types/content-items';
import type { PersonalCopy } from '@/lib/types/personalization';
import Link from 'next/link';

import { ContentItemAiPanel } from '@/components/catalog/content-item-ai-panel';
import {
  formatFileSize,
  formatGenreLabel,
  formatSeriesPosition,
  getLanguageGroupTitle,
} from '@/components/catalog/catalog-list-grouping';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ContentItemLibraryCheckbox } from '@/components/catalog/content-item-library-checkbox';
import { buildContentItemReaderHref } from '@/lib/formatters/catalog-navigation';
import { buildCatalogNarrativeSections } from '@/lib/formatters/catalog-narrative';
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

const HIDDEN_IDENTIFIER_SCHEMES = new Set(['flibusta-libid', 'flibusta-file']);

function getContributorLine(item: ContentItemDetailDto): string | null {
  if (item.contributors.length === 0) {
    return null;
  }

  const authors = item.contributors.filter((contributor) => contributor.role === 'author');
  const visibleContributors = authors.length > 0 ? authors : item.contributors;
  const names = visibleContributors.map((contributor) => contributor.display_name).filter(Boolean);

  return names.length > 0 ? names.join(', ') : null;
}

function getTechnicalDetails(item: ContentItemDetailDto): string | null {
  const parts = [
    typeof item.page_count === 'number' && Number.isFinite(item.page_count)
      ? `${item.page_count} стр.`
      : null,
    formatFileSize(item.file_size_bytes),
  ].filter((value): value is string => Boolean(value));

  return parts.length > 0 ? parts.join(' · ') : null;
}

function getSeriesLabel(item: ContentItemDetailDto): string | null {
  const seriesName = item.series_name?.trim();
  if (!seriesName) {
    return null;
  }

  const position = formatSeriesPosition(item.series_position);
  return position ? `${seriesName} · № ${position}` : seriesName;
}

function getLanguageLabel(language: string | null | undefined): string | null {
  if (!language?.trim()) {
    return null;
  }

  return getLanguageGroupTitle(language);
}

function getVisibleIdentifiers(item: ContentItemDetailDto): string | null {
  const identifiers = item.identifiers
    ?.filter((identifier) => !HIDDEN_IDENTIFIER_SCHEMES.has(identifier.scheme.trim().toLowerCase()))
    .map((identifier) => `${identifier.scheme}: ${identifier.value}`)
    .filter(Boolean);

  return identifiers && identifiers.length > 0 ? identifiers.join(' · ') : null;
}

function getMetaChips(item: ContentItemDetailDto): string[] {
  return [
    item.publication_year ? String(item.publication_year) : null,
    getLanguageLabel(item.language ?? null),
    ...(item.genres ?? []).map(formatGenreLabel),
    getTechnicalDetails(item),
  ].filter((value): value is string => Boolean(value));
}

function getSecondaryFacts(item: ContentItemDetailDto): Array<{ label: string; value: string }> {
  const publisherLine = [item.publisher, item.source_language ? `ориг. ${item.source_language}` : null]
    .filter(Boolean)
    .join(' · ');
  const originalTitle =
    item.original_title?.trim() && item.original_title.trim() !== item.title.trim()
      ? item.original_title.trim()
      : null;
  const identifierLine = getVisibleIdentifiers(item);

  return [
    originalTitle ? { label: 'Оригинал', value: originalTitle } : null,
    item.keywords.length > 0 ? { label: 'Ключевые слова', value: item.keywords.join(', ') } : null,
    publisherLine ? { label: 'Издатель', value: publisherLine } : null,
    identifierLine ? { label: 'Идентификаторы', value: identifierLine } : null,
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact));
}

export function ContentItemDetail({
  catalogReturnHref,
  item,
  personalCopy,
  isAuthenticated,
}: Readonly<ContentItemDetailProps>) {
  const contributorLine = getContributorLine(item);
  const seriesLabel = getSeriesLabel(item);
  const narrativeSections = buildCatalogNarrativeSections(item);
  const metaChips = getMetaChips(item);
  const secondaryFacts = getSecondaryFacts(item);

  return (
    <Card asChild className="detail-layout detail-hero p-6">
      <section>
        <header className="detail-header detail-hero-header">
          <div className="detail-topline">
            <span className="kicker">{contentTypeLabelMap[item.content_type]}</span>
          </div>

          <div className="detail-biblio">
            <h1 className="detail-title">{item.title}</h1>
            {contributorLine ? <p className="detail-authors">{contributorLine}</p> : null}
            {seriesLabel ? <p className="detail-series">{seriesLabel}</p> : null}
          </div>

          {metaChips.length > 0 ? (
            <div className="detail-meta-chips" aria-label="Сведения о книге">
              {metaChips.map((chip) => (
                <span key={chip} className="catalog-book-meta-chip">
                  {chip}
                </span>
              ))}
            </div>
          ) : null}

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
            <ContentItemLibraryCheckbox
              contentItemId={item.id}
              personalCopy={personalCopy}
              isAuthenticated={isAuthenticated}
              variant="inline"
            />
          </div>
          <p className="muted detail-scope-note">
            Карточка каталога описывает издание по метаданным. Полный текст — в читалке или в личном
            поиске, если книга уже в вашей библиотеке.
          </p>
        </header>

        <div className="detail-body-sections">
          {narrativeSections.map((section) => (
            <section key={section.heading} className="detail-copy-block">
              <h2 className="detail-copy-heading">{section.heading}</h2>
              <p className="detail-copy-text">{section.body}</p>
            </section>
          ))}

          {secondaryFacts.length > 0 ? (
            <dl className="detail-secondary-facts">
              {secondaryFacts.map((fact) => (
                <div key={fact.label} className="detail-secondary-fact">
                  <dt>{fact.label}</dt>
                  <dd>{fact.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          <ContentItemAiPanel contentItemId={item.id} title={item.title} />
        </div>
      </section>
    </Card>
  );
}
