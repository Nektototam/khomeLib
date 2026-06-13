import { fetchApi, fetchApiByUrl } from '@/lib/api/client';
import type { AiChatResponse, LibraryChatRequest } from '@/lib/types/ai';

const INTERNAL_AI_PROXY_PREFIX = '/api/internal/ai-proxy';

function fetchAiApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (typeof globalThis.window === 'undefined') {
    return fetchApi<T>(path, init);
  }

  return fetchApiByUrl<T>(`${INTERNAL_AI_PROXY_PREFIX}${path}`, init);
}

export async function chatAboutLibrary(payload: LibraryChatRequest): Promise<AiChatResponse> {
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

// New primary conversational endpoint (spec 022)
export async function chatConversational(
  payload: import('@/lib/types/ai').ConversationalChatRequest,
): Promise<import('@/lib/types/ai').ConversationalChatResponse> {
  return fetchAiApi<import('@/lib/types/ai').ConversationalChatResponse>('/ai/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

// Server-authoritative conversation history read API (A.3 / D.4)
export async function listConversations(
  params: { limit?: number; offset?: number } = {},
): Promise<import('@/lib/types/ai').ConversationListResponse> {
  const search = new URLSearchParams();
  if (params.limit != null) search.set('limit', String(params.limit));
  if (params.offset != null) search.set('offset', String(params.offset));
  const query = search.toString();
  return fetchAiApi<import('@/lib/types/ai').ConversationListResponse>(
    `/ai/conversations${query ? `?${query}` : ''}`,
  );
}

export async function getConversation(
  conversationId: string,
  params: { limit?: number; offset?: number } = {},
): Promise<import('@/lib/types/ai').ConversationDetailResponse> {
  const search = new URLSearchParams();
  if (params.limit != null) search.set('limit', String(params.limit));
  if (params.offset != null) search.set('offset', String(params.offset));
  const query = search.toString();
  return fetchAiApi<import('@/lib/types/ai').ConversationDetailResponse>(
    `/ai/conversations/${conversationId}${query ? `?${query}` : ''}`,
  );
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await fetchAiApi<void>(`/ai/conversations/${conversationId}`, {
    method: 'DELETE',
  });
}
