import { describe, expect, it } from 'vitest';

import {
  applyFoliateRendererAttributes,
  buildFoliateStyles,
  extractFlowMode,
  extractSavedPlaces,
  getExpectedFileExtension,
  isFoliateSupportedFormat,
  mergeFlowModeIntoViewPreferences,
  mergeSavedPlacesIntoViewPreferences,
  normalizeFoliateFilename,
  resolveInitialFoliateTarget,
} from '@/components/reader/foliate-config';
import { DEFAULT_READER_PREFERENCES_V1 } from '@/components/reader/reader-preferences';

describe('foliate-config', () => {
  it('recognizes foliate-supported formats and rejects plain text or pdf', () => {
    expect(isFoliateSupportedFormat('fb2')).toBe(true);
    expect(isFoliateSupportedFormat('FB2.ZIP')).toBe(true);
    expect(isFoliateSupportedFormat('epub')).toBe(true);
    expect(isFoliateSupportedFormat('mobi')).toBe(true);
    expect(isFoliateSupportedFormat('azw3')).toBe(true);
    expect(isFoliateSupportedFormat('cbz')).toBe(true);

    expect(isFoliateSupportedFormat('txt')).toBe(false);
    expect(isFoliateSupportedFormat('md')).toBe(false);
    expect(isFoliateSupportedFormat('pdf')).toBe(false);
    expect(isFoliateSupportedFormat(null)).toBe(false);
  });

  it('normalizes expected file extensions', () => {
    expect(getExpectedFileExtension('.epub')).toBe('epub');
    expect(getExpectedFileExtension('FB2')).toBe('fb2');
    expect(getExpectedFileExtension(null)).toBe('fb2');
  });

  it('normalizes uppercase filenames for foliate-js format detection', () => {
    expect(normalizeFoliateFilename('BOOK.FB2', 'fb2')).toBe('BOOK.fb2');
    expect(normalizeFoliateFilename('Archive.FB2.ZIP', 'fb2.zip')).toBe('Archive.fb2.zip');
    expect(normalizeFoliateFilename('COMIC.CBZ', 'cbz')).toBe('COMIC.cbz');
    expect(normalizeFoliateFilename('noext', 'fb2')).toBe('noext.fb2');
    expect(normalizeFoliateFilename('', 'epub')).toBe('book.epub');
  });

  it('defaults to paginated flow and round-trips scrolled flow in view_preferences', () => {
    expect(extractFlowMode({})).toBe('paginated');
    const merged = mergeFlowModeIntoViewPreferences({ existing: true }, 'scrolled');
    expect(extractFlowMode(merged)).toBe('scrolled');
    expect(merged.existing).toBe(true);
  });

  it('round-trips saved places in view_preferences', () => {
    const places = [
      {
        id: 'bm-1',
        label: 'Глава 1',
        hint: '12%',
        anchorId: 'epubcfi(/6/2!/4/2)',
        chunkOffset: null,
        chunkLimit: null,
        createdAt: '2026-12-21T10:00:00Z',
      },
    ];
    const merged = mergeSavedPlacesIntoViewPreferences({}, places);
    expect(extractSavedPlaces(merged)).toEqual(places);
  });

  it('prefers CFI over fraction over progress_percent when restoring location', () => {
    expect(resolveInitialFoliateTarget({ cfi: 'epubcfi(/6/4!/4/2)', fraction: 0.5 }, 40)).toBe(
      'epubcfi(/6/4!/4/2)',
    );
    expect(resolveInitialFoliateTarget({ fraction: 0.35 }, 40)).toEqual({ fraction: 0.35 });
    expect(resolveInitialFoliateTarget({}, 42)).toEqual({ fraction: 0.42 });
    expect(resolveInitialFoliateTarget({}, 0)).toBeNull();
  });

  it('builds theme-aware CSS and applies renderer attributes', () => {
    const css = buildFoliateStyles({
      ...DEFAULT_READER_PREFERENCES_V1,
      theme: 'dark',
      font_family: 'sans',
      text_scale: 'relaxed',
    });
    expect(css).toContain('#191b21');
    expect(css).toContain('21px');
    expect(css).toContain('color-scheme: dark');

    const el = document.createElement('div');
    applyFoliateRendererAttributes(el, DEFAULT_READER_PREFERENCES_V1, 'paginated', false);
    expect(el.getAttribute('flow')).toBe('paginated');
    expect(el.getAttribute('max-column-count')).toBe('1');
    expect(el.getAttribute('max-inline-size')).toBe('720px');
  });
});
