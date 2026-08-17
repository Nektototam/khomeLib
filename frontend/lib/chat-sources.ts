type ChatSourceLike = {
  content_item_id?: string;
  locator?: Record<string, unknown>;
};

export function buildChatSourceHref(source: ChatSourceLike): string | null {
  const contentItemId = source.content_item_id?.trim();
  if (!contentItemId) {
    return null;
  }

  const locator = source.locator;
  const hasLocator =
    locator != null && typeof locator === 'object' && Object.keys(locator).length > 0;

  if (hasLocator) {
    return `/items/${encodeURIComponent(contentItemId)}/read?locator=${encodeURIComponent(
      JSON.stringify(locator),
    )}`;
  }

  return `/items/${encodeURIComponent(contentItemId)}`;
}
