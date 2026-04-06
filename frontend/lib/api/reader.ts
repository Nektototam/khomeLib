import { fetchApi } from '@/lib/api/client';
import type { ReaderDescriptor } from '@/lib/types/reader';

export async function getContentItemReader(
  contentItemId: string,
): Promise<ReaderDescriptor> {
  return fetchApi<ReaderDescriptor>(`/content-items/${contentItemId}/read`);
}