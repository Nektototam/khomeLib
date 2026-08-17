import { describe, expect, it } from 'vitest';

import { formatScanJobMode, formatScanJobTitle } from '@/lib/formatters/scan-job-progress';

describe('scan job titles', () => {
  it('names incremental and full jobs in Russian', () => {
    expect(formatScanJobMode('incremental')).toBe('Досканирование');
    expect(formatScanJobMode('full')).toBe('Полное сканирование');
  });

  it('combines mode with the source name', () => {
    expect(formatScanJobTitle({ mode: 'full' }, 'Main NAS')).toBe(
      'Полное сканирование · Main NAS',
    );
    expect(formatScanJobTitle({ mode: 'incremental' }, null)).toBe(
      'Досканирование · несколько источников',
    );
  });
});
