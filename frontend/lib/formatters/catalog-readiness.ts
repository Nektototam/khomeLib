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
    switch (textStatus.embedding_status) {
      case 'ready':
        return {
          label: 'Чтение доступно',
          description: 'Reader сможет открыть личную копию и показать навигацию по тексту.',
          tone: 'ok',
        };
      case 'pending':
        return {
          label: 'Идёт подготовка',
          description: 'Читательский слой ещё собирается; часть функций появится чуть позже.',
          tone: 'warn',
        };
      case 'partial':
        return {
          label: 'Частично готово',
          description: 'Читать уже можно, но навигация по тексту пока неполная.',
          tone: 'warn',
        };
      case 'error':
        return {
          label: 'Нужна проверка',
          description: 'Подготовка текста сбилась; материал стоит перепроверить оператору.',
          tone: 'warn',
        };
      case 'not-indexed':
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

export function formatPreparedPlaces(textStatus: TextStatusDto | null): string {
  if (!textStatus) {
    return '—';
  }

  if (textStatus.prepared_segment_count <= 0) {
    return 'ещё не собраны';
  }

  return `${textStatus.prepared_segment_count} опорных мест`;
}