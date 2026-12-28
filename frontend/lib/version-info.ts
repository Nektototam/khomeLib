import { useCallback, useEffect, useState } from 'react';

export function normalizeVersion(value: string | null | undefined): string | null {
  if (!value) return null;
  const cleaned = value.trim().replace(/^[vV]/, '');
  return cleaned || null;
}

export function extractCoreVersion(value: string | null | undefined): string | null {
  const normalized = normalizeVersion(value);
  if (!normalized) return null;
  const core = normalized.split('+', 1)[0]?.trim();
  return core || null;
}

export function hasVersionMismatch(
  webVersionLabel: string,
  apiVersion: string | null | undefined,
): boolean {
  const web = extractCoreVersion(webVersionLabel);
  const api = extractCoreVersion(apiVersion);
  if (!web || !api) return false;
  return web !== api;
}

export function formatVersionDiagnostic(
  webVersionLabel: string,
  apiVersion: string | null | undefined,
): string {
  const web = normalizeVersion(webVersionLabel) ?? '0.0.0';
  const api = normalizeVersion(apiVersion);
  return [`Aristotle Web: v${web}`, `Aristotle API: ${api ? `v${api}` : 'unavailable'}`].join('\n');
}

type HealthCacheState = {
  apiVersion: string | null;
  status: 'unknown' | 'healthy' | 'down';
  fetchedAt: number;
};

const CACHE_TTL_MS = 60_000;

let cachedHealth: HealthCacheState = {
  apiVersion: null,
  status: 'unknown',
  fetchedAt: 0,
};
let inflightHealth: Promise<HealthCacheState> | null = null;
const listeners = new Set<(state: HealthCacheState) => void>();

function notifyListeners(next: HealthCacheState): void {
  cachedHealth = next;
  listeners.forEach((listener) => listener(next));
}

export function resetAristotleHealthCacheForTests(): void {
  cachedHealth = {
    apiVersion: null,
    status: 'unknown',
    fetchedAt: 0,
  };
  inflightHealth = null;
  listeners.clear();
}

async function fetchHealthCached(force = false): Promise<HealthCacheState> {
  if (!force && cachedHealth.fetchedAt > 0 && Date.now() - cachedHealth.fetchedAt < CACHE_TTL_MS) {
    return cachedHealth;
  }
  if (inflightHealth) {
    return inflightHealth;
  }

  inflightHealth = fetch('/api/internal/health', {
    method: 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
    .then(async (response) => {
      if (!response.ok) {
        const next: HealthCacheState = {
          apiVersion: null,
          status: 'down',
          fetchedAt: Date.now(),
        };
        notifyListeners(next);
        return next;
      }

      const payload = (await response.json()) as { status?: string; version?: string };
      const apiVersion = normalizeVersion(payload?.version);
      const next: HealthCacheState = {
        apiVersion,
        status: payload?.status === 'ok' && apiVersion ? 'healthy' : 'down',
        fetchedAt: Date.now(),
      };
      notifyListeners(next);
      return next;
    })
    .catch(() => {
      const next: HealthCacheState = {
        apiVersion: null,
        status: 'down',
        fetchedAt: Date.now(),
      };
      notifyListeners(next);
      return next;
    })
    .finally(() => {
      inflightHealth = null;
    });

  return inflightHealth;
}

export function useAristotleHealth({ enabled }: { enabled: boolean }) {
  const [state, setState] = useState<HealthCacheState>(cachedHealth);
  const [isFetching, setIsFetching] = useState(false);

  useEffect(() => {
    listeners.add(setState);
    if (
      enabled &&
      (cachedHealth.fetchedAt === 0 || Date.now() - cachedHealth.fetchedAt >= CACHE_TTL_MS)
    ) {
      setIsFetching(true);
      void fetchHealthCached(false).finally(() => setIsFetching(false));
    }
    return () => {
      listeners.delete(setState);
    };
  }, [enabled]);

  const refetch = useCallback(async () => {
    setIsFetching(true);
    try {
      await fetchHealthCached(true);
    } finally {
      setIsFetching(false);
    }
  }, []);

  return {
    apiVersion: state.apiVersion,
    status: state.status,
    isFetching,
    refetch,
  };
}
