import { describe, expect, it } from 'vitest';

import {
  findActiveParagraphIndex,
  findStartMsForParagraph,
  formatAudioTime,
  formatEstimatedCostUsd,
  formatQuotaCompact,
} from '@/components/reader/tts-sync';

describe('tts-sync helpers', () => {
  const entries = [
    { paragraph_idx: 0, start_ms: 0, end_ms: 1200 },
    { paragraph_idx: 1, start_ms: 2100, end_ms: 4500 },
    { paragraph_idx: 2, start_ms: 4850, end_ms: 8000 },
  ];

  it('finds active paragraph using binary search across boundaries and pauses', () => {
    expect(findActiveParagraphIndex([], 500)).toBeNull();
    expect(findActiveParagraphIndex(entries, -10)).toBeNull();
    expect(findActiveParagraphIndex(entries, 0)).toBe(0);
    expect(findActiveParagraphIndex(entries, 1199)).toBe(0);
    // During pause after paragraph 0, keeps paragraph 0 highlighted until paragraph 1 starts.
    expect(findActiveParagraphIndex(entries, 1600)).toBe(0);
    expect(findActiveParagraphIndex(entries, 2100)).toBe(1);
    expect(findActiveParagraphIndex(entries, 4850)).toBe(2);
    expect(findActiveParagraphIndex(entries, 9999)).toBe(2);
  });

  it('returns start_ms for known paragraph and null for missing', () => {
    expect(findStartMsForParagraph(entries, 1)).toBe(2100);
    expect(findStartMsForParagraph(entries, 99)).toBeNull();
  });

  it('formats durations, quota usage, and estimated cost', () => {
    expect(formatAudioTime(0)).toBe('0:00');
    expect(formatAudioTime(65_000)).toBe('1:05');
    expect(formatAudioTime(3_723_000)).toBe('1:02:03');
    expect(formatQuotaCompact(180_000, 950_000)).toBe('180k / 950k симв.');
    expect(formatQuotaCompact(1_200_000, 2_000_000)).toBe('1.2M / 2M симв.');
    expect(formatEstimatedCostUsd(0)).toBe('$0.00');
    expect(formatEstimatedCostUsd(0.004)).toBe('<$0.01');
    expect(formatEstimatedCostUsd(1.234)).toBe('~$1.23');
  });
});
