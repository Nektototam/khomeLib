const DEFAULT_LIMIT = 20;

export type CatalogSearchParams = {
  q: string;
  limit: number;
  offset: number;
};

function pickFirst(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed)) {
    return fallback;
  }

  return parsed;
}

export function normalizeCatalogSearchParams(
  raw: Record<string, string | string[] | undefined>,
): CatalogSearchParams {
  const q = pickFirst(raw.q)?.trim() ?? '';
  const limit = Math.max(1, parseInteger(pickFirst(raw.limit), DEFAULT_LIMIT));
  const offset = Math.max(0, parseInteger(pickFirst(raw.offset), 0));

  return { q, limit, offset };
}

export function buildCatalogHref(
  current: CatalogSearchParams,
  changes: Partial<CatalogSearchParams>,
): string {
  const next = {
    ...current,
    ...changes,
  };
  const params = new URLSearchParams();

  if (next.q) {
    params.set('q', next.q);
  }
  if (next.limit !== DEFAULT_LIMIT) {
    params.set('limit', String(next.limit));
  }
  if (next.offset > 0) {
    params.set('offset', String(next.offset));
  }

  const query = params.toString();
  return query ? `/?${query}` : '/';
}

export function getPageNumber(offset: number, limit: number): number {
  return Math.floor(offset / limit) + 1;
}
