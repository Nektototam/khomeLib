import type { ContentItemCardDto, TextStatusDto } from '@/lib/types/content-items';

type ReadinessTone = 'ok' | 'warn';

export type CatalogReadiness = {
  label: string;
  description: string;
  tone: ReadinessTone;
};

export function getCatalogCardReadiness(item: ContentItemCardDto): CatalogReadiness | null {
  return item.has_text
    ? null
    : {
        label: 'Чтение пока недоступно',
        description: 'Запись уже есть в каталоге, но текст для чтения ещё не появился.',
        tone: 'warn',
      };
}

export function getCatalogPreviewReadiness(
  textStatus: TextStatusDto | null,
  fallback: ContentItemCardDto | null,
): CatalogReadiness | null {
  if (textStatus) {
    switch (textStatus.reader_status) {
      case 'ready':
        return null;
      case 'pending':
        return {
          label: 'Чтение скоро появится',
          description: 'Текст ещё обрабатывается; попробуйте открыть материал чуть позже.',
          tone: 'warn',
        };
      case 'unavailable':
      default:
        return {
          label: 'Чтение пока недоступно',
          description: 'В библиотеке уже есть запись, но открыть материал для чтения пока нельзя.',
          tone: 'warn',
        };
    }
  }

  return getCatalogCardReadiness(
    fallback ?? {
      id: '',
      content_type: 'book',
      title: '',
      language: null,
      publication_year: null,
      summary: null,
      has_text: false,
      has_cover: false,
      metadata_quality: 'raw',
      search_scope: 'catalog-metadata',
      primary_file: null,
      cover_url: null,
    },
  );
}

export function formatTextReadinessDetails(textStatus: TextStatusDto | null): string {
  if (!textStatus) {
    return '—';
  }

  if (!textStatus.has_text) {
    return 'текст ещё не подготовлен';
  }

  const parts = [`${textStatus.char_count.toLocaleString('ru-RU')} знаков`];
  if (textStatus.extraction_method) {
    parts.push(textStatus.extraction_method);
  }
  return parts.join(' • ');
}