import type { ContentItemCardDto, TextStatusDto } from '@/lib/types/content-items';

type ReadinessTone = 'ok' | 'warn';

export type CatalogReadiness = {
  label: string;
  description: string;
  tone: ReadinessTone;
};

export function getCatalogCardReadiness(item: ContentItemCardDto): CatalogReadiness {
  return item.has_text
    ? {
        label: 'Текст подготовлен',
        description: 'Текстовый слой уже собран для reader; детали навигации и AI смотрите в карточке.',
        tone: 'ok',
      }
    : {
        label: 'Нужна подготовка',
        description: 'Источник уже в библиотеке, но читательский слой ещё собирается.',
        tone: 'warn',
      };
}

export function getCatalogPreviewReadiness(
  textStatus: TextStatusDto | null,
  fallback: ContentItemCardDto | null,
): CatalogReadiness {
  if (textStatus) {
    switch (textStatus.reader_status) {
      case 'ready':
        return {
          label: 'Чтение доступно',
          description: 'Reader сможет открыть личную копию или runtime-представление текста.',
          tone: 'ok',
        };
      case 'pending':
        return {
          label: 'Идёт подготовка',
          description: 'Читательский слой ещё собирается; попробуйте открыть материал чуть позже.',
          tone: 'warn',
        };
      case 'unavailable':
      default:
        return {
          label: 'Ещё не подготовлено',
          description: 'В библиотеке есть запись, но reader-представление ещё не собрано.',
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