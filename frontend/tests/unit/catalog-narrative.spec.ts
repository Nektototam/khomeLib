import { describe, expect, it } from 'vitest';

import { buildCatalogNarrativeSections } from '@/lib/formatters/catalog-narrative';

describe('buildCatalogNarrativeSections', () => {
  it('keeps distinct summary and annotation as separate sections', () => {
    expect(
      buildCatalogNarrativeSections({
        summary: 'Короткий абзац для списка.',
        annotation: 'Полная издательская аннотация.',
      }),
    ).toEqual([
      { heading: 'Аннотация', body: 'Полная издательская аннотация.' },
      { heading: 'Кратко', body: 'Короткий абзац для списка.' },
    ]);
  });

  it('shows one annotation when summary repeats the same text', () => {
    expect(
      buildCatalogNarrativeSections({
        summary: '  Путешествия в Зону меняют человека. ',
        annotation: 'Путешествия в Зону меняют человека.',
        description: 'Путешествия в Зону меняют человека.',
      }),
    ).toEqual([
      { heading: 'Аннотация', body: 'Путешествия в Зону меняют человека.' },
    ]);
  });

  it('falls back to summary when annotation is empty', () => {
    expect(
      buildCatalogNarrativeSections({
        summary: 'Философская научная фантастика.',
        annotation: null,
      }),
    ).toEqual([{ heading: 'Кратко', body: 'Философская научная фантастика.' }]);
  });
});
