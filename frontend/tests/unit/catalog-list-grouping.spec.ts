import { describe, expect, it } from 'vitest';

import { buildLanguageGroups } from '@/components/catalog/catalog-list-grouping';
import type { ContentItemCardDto } from '@/lib/types/content-items';

function buildItem(overrides: Partial<ContentItemCardDto> & Pick<ContentItemCardDto, 'id' | 'title'>): ContentItemCardDto {
  const { id, title, ...rest } = overrides;

  return {
    id,
    content_type: 'book',
    title,
    original_title: null,
    language: 'en',
    publication_year: null,
    summary: null,
    has_text: true,
    has_cover: false,
    metadata_quality: 'verified',
    contributors: [
      { person_id: 'person-1', display_name: 'Author Example', role: 'author' },
    ],
    genres: ['sf'],
    keywords: [],
    series_name: null,
    series_position: null,
    identifiers: [],
    file_size_bytes: null,
    page_count: null,
    search_scope: 'catalog-metadata',
    primary_file: null,
    cover_url: null,
    ...rest,
  };
}

describe('catalog list grouping', () => {
  it('groups matching works under a canonical title and splits them into editions', () => {
    const groups = buildLanguageGroups([
      buildItem({
        id: 'item-1',
        title: 'Roadside Picnic',
        original_title: 'Пикник на обочине',
        publication_year: 1977,
        identifiers: [{ scheme: 'isbn', value: '978-1' }],
        contributors: [
          { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
          { person_id: 'person-2', display_name: 'Boris Strugatsky', role: 'author' },
          { person_id: 'person-3', display_name: 'Antonina Bouis', role: 'translator' },
        ],
        primary_file: { id: 'file-1', media_format: 'epub', storage_root_id: 'root-1' },
      }),
      buildItem({
        id: 'item-2',
        title: 'Roadside Picnic',
        original_title: 'Пикник на обочине',
        publication_year: 1977,
        identifiers: [{ scheme: 'isbn', value: '978-1' }],
        contributors: [
          { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
          { person_id: 'person-2', display_name: 'Boris Strugatsky', role: 'author' },
          { person_id: 'person-3', display_name: 'Antonina Bouis', role: 'translator' },
        ],
        primary_file: { id: 'file-2', media_format: 'fb2', storage_root_id: 'root-1' },
      }),
      buildItem({
        id: 'item-3',
        title: 'Picnic by the Roadside',
        original_title: 'Пикник на обочине',
        publication_year: 1991,
        contributors: [
          { person_id: 'person-1', display_name: 'Arkady Strugatsky', role: 'author' },
          { person_id: 'person-2', display_name: 'Boris Strugatsky', role: 'author' },
          { person_id: 'person-4', display_name: 'Olena Bormashenko', role: 'translator' },
        ],
        primary_file: { id: 'file-3', media_format: 'fb2', storage_root_id: 'root-1' },
      }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe('English');
    expect(groups[0].seriesGroups).toHaveLength(1);

    const workGroup = groups[0].seriesGroups[0].workGroups[0];
    expect(workGroup.canonicalTitle).toBe('Roadside Picnic');
    expect(workGroup.items).toHaveLength(3);
    expect(workGroup.editions).toHaveLength(2);
    expect(workGroup.editions.map((edition) => edition.title)).toEqual([
      'Издание 1977',
      'Издание 1991',
    ]);
    expect(workGroup.editions[0].items.map((item) => item.id)).toEqual(['item-1', 'item-2']);
    expect(workGroup.editions[1].items.map((item) => item.id)).toEqual(['item-3']);
  });

  it('keeps series ahead of standalone items and orders series by position', () => {
    const groups = buildLanguageGroups([
      buildItem({ id: 'standalone', title: 'Standalone Essay', language: 'ru' }),
      buildItem({
        id: 'series-2',
        title: 'Second Volume',
        language: 'ru',
        series_name: 'Chronicles',
        series_position: 2,
      }),
      buildItem({
        id: 'series-1',
        title: 'First Volume',
        language: 'ru',
        series_name: 'Chronicles',
        series_position: 1,
      }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0].title).toBe('Русский');
    expect(groups[0].seriesGroups.map((group) => group.title)).toEqual(['Chronicles', 'Вне серий']);
    expect(groups[0].seriesGroups[0].workGroups.map((group) => group.representativeItem.id)).toEqual([
      'series-1',
      'series-2',
    ]);
  });

  it('merges annotated and short series labels into one bibliography group', () => {
    const groups = buildLanguageGroups([
      buildItem({
        id: 'black-1',
        title: 'Десять поверженных',
        language: 'ru',
        series_name: 'Черный отряд [Кук]',
        series_position: 1,
      }),
      buildItem({
        id: 'black-2',
        title: 'Тени сгущаются',
        language: 'ru',
        series_name: 'Черный отряд',
        series_position: 2,
      }),
      buildItem({
        id: 'garrett-short',
        title: 'Позолоченные латунные кости',
        language: 'ru',
        series_name: 'Гаррет',
        series_position: 13,
      }),
      buildItem({
        id: 'garrett-long',
        title: 'Золотые сердца с червоточинкой',
        language: 'ru',
        series_name: 'Приключения Гаррета',
        series_position: 2,
      }),
    ]);

    expect(groups[0].seriesGroups.map((group) => group.title)).toEqual([
      'Черный отряд',
      'Приключения Гаррета',
    ]);
    expect(groups[0].seriesGroups[0].itemsCount).toBe(2);
    expect(groups[0].seriesGroups[0].workGroups.map((group) => group.representativeItem.id)).toEqual([
      'black-1',
      'black-2',
    ]);
    expect(groups[0].seriesGroups[1].workGroups.map((group) => group.representativeItem.id)).toEqual([
      'garrett-long',
      'garrett-short',
    ]);
  });
});
