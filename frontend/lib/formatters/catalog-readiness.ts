import type { ContentItemCardDto } from '@/lib/types/content-items';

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
        description: 'Карточка уже есть в каталоге, но текст для чтения ещё не появился.',
        tone: 'warn',
      };
}

