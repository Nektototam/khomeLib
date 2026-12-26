import {
  ApiError,
  fetchAuthenticatedApi,
  fetchAuthenticatedApiByUrl,
} from '@/lib/api/client';
import type {
  TtsBookStatus,
  TtsChapterSync,
  TtsConfig,
  TtsLocatedPosition,
  TtsLocateInput,
  TtsPlaybackState,
  TtsPlaybackStateUpdateInput,
  TtsPrepareChapterResponse,
  TtsQuotaExceededDetails,
} from '@/lib/types/tts';

function isBrowserRuntime(): boolean {
  return typeof globalThis.window !== 'undefined';
}

function getTtsProxyUrl(path: string): string {
  return `/api/internal/tts-proxy${path}`;
}

async function fetchTtsApi<T>(path: string, init?: RequestInit): Promise<T> {
  if (isBrowserRuntime()) {
    return fetchAuthenticatedApiByUrl<T>(getTtsProxyUrl(path), init);
  }
  return fetchAuthenticatedApi<T>(path, init);
}

export function isTtsQuotaExceededError(
  error: unknown,
): error is ApiError & { details: TtsQuotaExceededDetails } {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    error.code === 'tts_quota_exceeded' &&
    typeof error.details?.chars_required === 'number' &&
    typeof error.details?.chars_remaining === 'number' &&
    typeof error.details?.monthly_limit === 'number'
  );
}

export async function getTtsConfig(): Promise<TtsConfig> {
  return fetchTtsApi<TtsConfig>('/tts/config');
}

export async function getTtsStatus(
  contentItemId: string,
  voiceId?: string | null,
): Promise<TtsBookStatus> {
  const query = voiceId ? `?voice_id=${encodeURIComponent(voiceId)}` : '';
  return fetchTtsApi<TtsBookStatus>(`/content-items/${contentItemId}/tts/status${query}`);
}

export async function prepareTtsChapter(
  contentItemId: string,
  chapterIdx: number,
  options?: { voiceId?: string | null; allowOverQuota?: boolean },
): Promise<TtsPrepareChapterResponse> {
  return fetchTtsApi<TtsPrepareChapterResponse>(
    `/content-items/${contentItemId}/tts/chapters/${chapterIdx}/prepare`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        voice_id: options?.voiceId ?? null,
        allow_over_quota: Boolean(options?.allowOverQuota),
      }),
    },
  );
}

export async function getTtsChapterSync(
  contentItemId: string,
  chapterIdx: number,
  voiceId?: string | null,
): Promise<TtsChapterSync> {
  const query = voiceId ? `?voice_id=${encodeURIComponent(voiceId)}` : '';
  return fetchTtsApi<TtsChapterSync>(
    `/content-items/${contentItemId}/tts/chapters/${chapterIdx}/sync${query}`,
  );
}

export function buildTtsAudioUrl(
  contentItemId: string,
  chapterIdx: number,
  voiceId?: string | null,
): string {
  const query = voiceId ? `?voice_id=${encodeURIComponent(voiceId)}` : '';
  return `/api/internal/tts-proxy/content-items/${contentItemId}/tts/chapters/${chapterIdx}/audio${query}`;
}

export async function saveTtsState(
  contentItemId: string,
  payload: TtsPlaybackStateUpdateInput,
  options?: { keepalive?: boolean },
): Promise<TtsPlaybackState> {
  return fetchTtsApi<TtsPlaybackState>(`/content-items/${contentItemId}/tts/state`, {
    method: 'PUT',
    ...(options?.keepalive ? { keepalive: true } : {}),
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      provider: payload.provider ?? 'google_chirp3_hd',
      voice_id: payload.voice_id ?? null,
      playback_rate: payload.playback_rate,
      chapter_idx: payload.chapter_idx,
      position_ms: payload.position_ms,
      paragraph_idx: payload.paragraph_idx,
    }),
  });
}

export async function locateTtsPosition(
  contentItemId: string,
  payload: TtsLocateInput,
): Promise<TtsLocatedPosition> {
  return fetchTtsApi<TtsLocatedPosition>(`/content-items/${contentItemId}/tts/locate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      excerpt: payload.excerpt ?? null,
      toc_label: payload.toc_label ?? null,
      fraction: payload.fraction ?? null,
    }),
  });
}

export async function deleteTtsCache(contentItemId: string): Promise<void> {
  return fetchTtsApi<void>(`/content-items/${contentItemId}/tts`, {
    method: 'DELETE',
  });
}
