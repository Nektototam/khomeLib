export type LyceumMode = 'book' | 'passage';

export type LyceumContext = {
  mode: LyceumMode | null;
  contentItemId: string | null;
  title: string | null;
  fragment: string | null;
  placeLabel: string | null;
  placeHint: string | null;
};

type SearchParamsRecord = Record<string, string | string[] | undefined>;

type BuildLyceumBookHrefArgs = {
  contentItemId: string;
  title?: string | null;
};

type BuildLyceumPassageHrefArgs = BuildLyceumBookHrefArgs & {
  fragment: string;
  placeLabel?: string | null;
  placeHint?: string | null;
};

function getSingleValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) {
    return getSingleValue(value[0]);
  }

  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function setIfPresent(
  searchParams: URLSearchParams,
  key: string,
  value: string | null | undefined,
) {
  const normalized = value?.trim();
  if (normalized) {
    searchParams.set(key, normalized);
  }
}

export function buildLyceumBookHref({ contentItemId, title }: BuildLyceumBookHrefArgs): string {
  const searchParams = new URLSearchParams();
  searchParams.set('mode', 'book');
  searchParams.set('contentItemId', contentItemId);
  setIfPresent(searchParams, 'title', title);
  return `/lyceum?${searchParams.toString()}`;
}

export function buildLyceumPassageHref({
  contentItemId,
  title,
  fragment,
  placeLabel,
  placeHint,
}: BuildLyceumPassageHrefArgs): string {
  const searchParams = new URLSearchParams();
  searchParams.set('mode', 'passage');
  searchParams.set('contentItemId', contentItemId);
  searchParams.set('fragment', fragment.trim());
  setIfPresent(searchParams, 'title', title);
  setIfPresent(searchParams, 'placeLabel', placeLabel);
  setIfPresent(searchParams, 'placeHint', placeHint);
  return `/lyceum?${searchParams.toString()}`;
}

export function parseLyceumContext(searchParams: SearchParamsRecord): LyceumContext {
  const contentItemId = getSingleValue(searchParams.contentItemId);
  const fragment = getSingleValue(searchParams.fragment);
  const requestedMode = getSingleValue(searchParams.mode);
  const normalizedMode: LyceumMode | null =
    requestedMode === 'book' || requestedMode === 'passage' ? requestedMode : null;
  let mode: LyceumMode | null = normalizedMode;
  if (mode === null) {
    if (fragment && contentItemId) {
      mode = 'passage';
    } else if (contentItemId) {
      mode = 'book';
    }
  }

  return {
    mode,
    contentItemId,
    title: getSingleValue(searchParams.title),
    fragment,
    placeLabel: getSingleValue(searchParams.placeLabel),
    placeHint: getSingleValue(searchParams.placeHint),
  };
}
