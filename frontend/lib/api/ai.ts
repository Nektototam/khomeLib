import { ApiError, fetchApi, fetchApiByUrl, getApiBaseUrl } from '@/lib/api/client';
import { parseSseBlock, splitSseBuffer } from '@/lib/chat-sse';
import type { AiChatResponse, ConversationalChatResponse, LibraryChatRequest } from '@/lib/types/ai';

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
export type ChatConversationalOptions = {
  signal?: AbortSignal;
  onToken?: (text: string) => void;
};

function conversationalStreamUrl(): string {
  if (typeof globalThis.window === 'undefined') {
    return `${getApiBaseUrl()}/ai/chat/stream`;
  }

  return `${INTERNAL_AI_PROXY_PREFIX}/ai/chat/stream`;
}

export async function chatConversational(
  payload: import('@/lib/types/ai').ConversationalChatRequest,
  options: ChatConversationalOptions = {},
): Promise<ConversationalChatResponse> {
  let response: Response;
  try {
    response = await fetch(conversationalStreamUrl(), {
      method: 'POST',
      cache: 'no-store',
      signal: options.signal,
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new ApiError(0, 'API временно недоступен. Проверьте, что backend запущен.');
  }

  if (!response.ok) {
    let message = `API request failed with status ${response.status}`;
    try {
      const payloadJson = (await response.json()) as { detail?: string };
      message = payloadJson.detail ?? message;
    } catch {
      // Keep the status fallback when the error body is not JSON.
    }
    throw new ApiError(response.status, message);
  }

  if (!response.body) {
    throw new ApiError(0, 'Поток ответа пуст.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let donePayload: ConversationalChatResponse | null = null;
  let streamError: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    const { frames, rest } = splitSseBuffer(buffer);
    buffer = rest;
    for (const frame of frames) {
      const parsed = parseSseBlock(frame);
      if (!parsed) {
        continue;
      }
      if (parsed.event === 'token') {
        const text = (parsed.data as { text?: string } | null)?.text;
        if (text) {
          options.onToken?.(text);
        }
      } else if (parsed.event === 'done') {
        donePayload = parsed.data as ConversationalChatResponse;
      } else if (parsed.event === 'error') {
        streamError = (parsed.data as { message?: string } | null)?.message ?? 'Ошибка потока.';
      }
    }
  }

  if (streamError) {
    throw new ApiError(0, streamError);
  }
  if (!donePayload) {
    throw new ApiError(0, 'Поток завершился без ответа Аристотеля.');
  }
  return donePayload;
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
