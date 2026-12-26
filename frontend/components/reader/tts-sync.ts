import type { TtsSyncEntry } from '@/lib/types/tts';

/**
 * Binary search over monotonic sync entries to locate the paragraph covering positionMs.
 * Returns null if entries is empty or positionMs is before the first entry.
 */
export function findActiveParagraphIndex(
  entries: readonly TtsSyncEntry[],
  positionMs: number,
): number | null {
  if (entries.length === 0 || positionMs < entries[0].start_ms) {
    return null;
  }

  let low = 0;
  let high = entries.length - 1;
  let candidate: number | null = null;

  while (low <= high) {
    const mid = (low + high) >>> 1;
    const entry = entries[mid];
    if (entry.start_ms <= positionMs) {
      candidate = entry.paragraph_idx;
      if (positionMs < entry.end_ms) {
        return entry.paragraph_idx;
      }
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return candidate;
}

export function findStartMsForParagraph(
  entries: readonly TtsSyncEntry[],
  paragraphIdx: number,
): number | null {
  const match = entries.find((entry) => entry.paragraph_idx === paragraphIdx);
  return match ? match.start_ms : null;
}

export function formatAudioTime(ms: number): string {
  const safeSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  const paddedSeconds = String(seconds).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

export function formatQuotaCompact(used: number, limit: number): string {
  const formatCount = (value: number): string => {
    const safe = Math.max(0, Math.round(value));
    if (safe >= 1_000_000) {
      return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    }
    if (safe >= 1000) {
      return `${Math.round(safe / 1000)}k`;
    }
    return String(safe);
  };
  return `${formatCount(used)} / ${formatCount(limit)} симв.`;
}

export function formatEstimatedCostUsd(usd: number): string {
  if (!Number.isFinite(usd) || usd <= 0) {
    return '$0.00';
  }
  if (usd < 0.01) {
    return '<$0.01';
  }
  return `~$${usd.toFixed(2)}`;
}
