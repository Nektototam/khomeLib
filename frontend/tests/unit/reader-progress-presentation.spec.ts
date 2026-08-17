import { describe, expect, it } from 'vitest';

import {
  buildZenToolbarProgress,
  getReaderLocationLabel,
} from '@/components/reader/reader-progress-presentation';

describe('reader progress presentation', () => {
  it('keeps a chapter title in zen stats and drops the redundant section prefix', () => {
    expect(getReaderLocationLabel('Chapter 2')).toBe('Chapter 2');
    expect(getReaderLocationLabel('Продолжить чтение')).toBeNull();
    expect(getReaderLocationLabel('Полный текст')).toBeNull();
    expect(
      buildZenToolbarProgress('Chapter 2', 'В разделе: Страница 1 из 2 · 0%'),
    ).toEqual({
      locationLabel: 'Chapter 2',
      pageLabel: 'Страница 1 из 2 · 0%',
    });
  });
});
