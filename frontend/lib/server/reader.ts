import { fetchApiWithSession } from '@/lib/server/session';
import type { ReaderDescriptor } from '@/lib/types/reader';

type GetContentItemReaderOptions = {
  chunkOffset?: number;
  chunkLimit?: number;
};

export async function getContentItemReaderForSession(
  contentItemId: string,
  options: GetContentItemReaderOptions = {},
): Promise<ReaderDescriptor> {
  const params = new URLSearchParams();

  if (options.chunkOffset !== undefined) {
    params.set('chunk_offset', String(options.chunkOffset));
  }

  if (options.chunkLimit !== undefined) {
    params.set('chunk_limit', String(options.chunkLimit));
  }

  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return fetchApiWithSession<ReaderDescriptor>(`/content-items/${contentItemId}/read${suffix}`);
}