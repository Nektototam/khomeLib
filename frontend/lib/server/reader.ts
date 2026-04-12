import { fetchApiWithSession } from '@/lib/server/session';
import type { ReaderDescriptor } from '@/lib/types/reader';

export async function getContentItemReaderForSession(
  contentItemId: string,
): Promise<ReaderDescriptor> {
  return fetchApiWithSession<ReaderDescriptor>(`/content-items/${contentItemId}/read`);
}
