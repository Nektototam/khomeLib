import { buildCatalogHref, type CatalogSearchParams } from '@/lib/formatters/catalog-query';

const CATALOG_RETURN_QUERY_PARAM = 'catalog';
const INTERNAL_ORIGIN = 'https://catalog.local';

function pickFirst(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function buildCatalogReturnHref(currentParams: CatalogSearchParams): string {
  return buildCatalogHref(currentParams, {});
}

export function normalizeCatalogReturnHref(value: string | null | undefined): string | null {
  const trimmedValue = value?.trim();
  if (!trimmedValue || !trimmedValue.startsWith('/catalog')) {
    return null;
  }

  try {
    const parsedUrl = new URL(trimmedValue, INTERNAL_ORIGIN);
    if (parsedUrl.origin !== INTERNAL_ORIGIN || parsedUrl.pathname !== '/catalog') {
      return null;
    }

    return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;
  } catch {
    return null;
  }
}

function appendCatalogReturnParam(pathname: string, catalogReturnHref?: string | null): string {
  const normalizedCatalogReturnHref = normalizeCatalogReturnHref(catalogReturnHref);
  if (!normalizedCatalogReturnHref) {
    return pathname;
  }

  const parsedUrl = new URL(pathname, INTERNAL_ORIGIN);
  parsedUrl.searchParams.set(CATALOG_RETURN_QUERY_PARAM, normalizedCatalogReturnHref);
  return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;
}

export function buildContentItemHref(
  contentItemId: string,
  catalogReturnHref?: string | null,
): string {
  return appendCatalogReturnParam(`/items/${encodeURIComponent(contentItemId)}`, catalogReturnHref);
}

export function buildContentItemReaderHref(
  contentItemId: string,
  catalogReturnHref?: string | null,
): string {
  return appendCatalogReturnParam(
    `/items/${encodeURIComponent(contentItemId)}/read`,
    catalogReturnHref,
  );
}

export function getCatalogReturnHrefFromSearchParams(
  searchParams?: Record<string, string | string[] | undefined>,
): string | null {
  return normalizeCatalogReturnHref(pickFirst(searchParams?.[CATALOG_RETURN_QUERY_PARAM]));
}

export function getCatalogReturnHrefFromViewPreferences(
  viewPreferences?: Record<string, unknown> | null,
): string | null {
  const rawValue =
    typeof viewPreferences?.catalog_return_href === 'string'
      ? viewPreferences.catalog_return_href
      : null;
  return normalizeCatalogReturnHref(rawValue);
}

export function buildContentItemResumeHref(
  contentItemId: string,
  anchorId?: string | null,
  catalogReturnHref?: string | null,
): string {
  const href = buildContentItemReaderHref(contentItemId, catalogReturnHref);
  const normalizedAnchorId = anchorId?.trim();
  if (!normalizedAnchorId) {
    return href;
  }

  const parsedUrl = new URL(href, INTERNAL_ORIGIN);
  parsedUrl.hash = normalizedAnchorId;
  return `${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;
}
