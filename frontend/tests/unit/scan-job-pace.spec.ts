import { describe, expect, it } from 'vitest';

import {
  formatDuration,
  formatScanJobRate,
  getExpectedFileTotal,
  getScanJobCurrentPath,
  getScanJobPace,
} from '@/lib/formatters/scan-job-progress';
import type { ScanJobDto } from '@/lib/types/admin';

function makeJob(overrides: Partial<ScanJobDto> & Pick<ScanJobDto, 'stats'>): ScanJobDto {
  return {
    id: 'job-1',
    storage_root_id: 'root-1',
    job_type: 'scan',
    mode: 'full',
    status: 'running',
    started_at: '2026-04-03T14:00:00Z',
    finished_at: null,
    requested_action: null,
    requested_action_at: null,
    ...overrides,
  };
}

describe('scan job pace', () => {
  it('formats durations without padding hours', () => {
    expect(formatDuration(12)).toBe('12 сек');
    expect(formatDuration(60)).toBe('1 мин 0 сек');
    expect(formatDuration(3725)).toBe('1 ч 2 мин');
  });

  it('joins archive member into the current path', () => {
    expect(
      getScanJobCurrentPath({
        lastCompletedRelativePath: 'lib/archive.zip',
        lastCompletedArchiveMemberPath: 'book.fb2',
      }),
    ).toBe('lib/archive.zip → book.fb2');
  });

  it('prefers maxFiles over sibling history for expected total', () => {
    const job = makeJob({ stats: { maxFiles: 40, filesDiscovered: 3 } });
    const siblings = [
      makeJob({
        id: 'job-old',
        status: 'completed',
        stats: { filesDiscovered: 900 },
      }),
    ];

    expect(getExpectedFileTotal(job, siblings)).toBe(40);
  });

  it('uses a completed sibling on the same root when maxFiles is absent', () => {
    const job = makeJob({ stats: { filesDiscovered: 12 } });
    const siblings = [
      makeJob({
        id: 'job-old',
        status: 'completed',
        stats: { filesDiscovered: 120 },
      }),
      makeJob({
        id: 'job-other-root',
        storage_root_id: 'root-2',
        status: 'completed',
        stats: { filesDiscovered: 5000 },
      }),
    ];

    expect(getExpectedFileTotal(job, siblings)).toBe(120);
  });

  it('does not invent an ETA on the first full scan', () => {
    const pace = getScanJobPace(
      makeJob({
        stats: {
          filesDiscovered: 12,
          lastCompletedRelativePath: 'authors/pushkin/evgeny.fb2',
        },
      }),
      { nowMs: Date.parse('2026-04-03T14:01:00Z') },
    );

    expect(pace.elapsedSeconds).toBe(60);
    expect(pace.filesPerMinute).toBe(12);
    expect(pace.expectedTotal).toBeNull();
    expect(pace.etaSeconds).toBeNull();
    expect(pace.currentPath).toBe('authors/pushkin/evgeny.fb2');
    expect(pace.canCloseTab).toBe(true);
  });

  it('hides rate until enough time has passed', () => {
    const pace = getScanJobPace(
      makeJob({ stats: { filesDiscovered: 12 } }),
      { nowMs: Date.parse('2026-04-03T14:00:20Z') },
    );

    expect(pace.elapsedSeconds).toBe(20);
    expect(pace.filesPerMinute).toBeNull();
    expect(formatScanJobRate(pace.filesPerMinute)).toBe('—');
  });

  it('estimates remaining time when maxFiles is known', () => {
    const pace = getScanJobPace(
      makeJob({
        stats: {
          filesDiscovered: 12,
          maxFiles: 120,
        },
      }),
      { nowMs: Date.parse('2026-04-03T14:01:00Z') },
    );

    expect(pace.expectedTotal).toBe(120);
    expect(pace.remainingFiles).toBe(108);
    expect(pace.etaSeconds).toBe(540);
    expect(formatDuration(pace.etaSeconds)).toBe('9 мин 0 сек');
  });
});
