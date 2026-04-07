import { fetchApi, fetchApiByUrl } from '@/lib/api/client';
import type { AiChatResponse, LibraryChatRequest } from '@/lib/types/ai';

const INTERNAL_AI_PROXY_PREFIX = '/api/internal/ai-proxy';

function fetchAiApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (typeof globalThis.window === 'undefined') {
    return fetchApi<T>(path, init);
  }

  return fetchApiByUrl<T>(`${INTERNAL_AI_PROXY_PREFIX}${path}`, init);
}

export async function chatAboutLibrary(
  payload: LibraryChatRequest,
): Promise<AiChatResponse> {
  return fetchAiApi<AiChatResponse>('/ai/chat/library', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export async function chatAboutContentItem(
  contentItemId: string,
  payload: LibraryChatRequest,
): Promise<AiChatResponse> {
  return fetchAiApi<AiChatResponse>(`/ai/chat/content-items/${contentItemId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}