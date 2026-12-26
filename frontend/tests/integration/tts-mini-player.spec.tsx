import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api/client';

const {
  getTtsStatus,
  prepareTtsChapter,
  getTtsChapterSync,
  locateTtsPosition,
  saveTtsState,
  deleteTtsCache,
} = vi.hoisted(() => ({
  getTtsStatus: vi.fn(),
  prepareTtsChapter: vi.fn(),
  getTtsChapterSync: vi.fn(),
  locateTtsPosition: vi.fn(),
  saveTtsState: vi.fn(),
  deleteTtsCache: vi.fn(),
}));

vi.mock('@/lib/api/tts', () => ({
  getTtsStatus,
  prepareTtsChapter,
  getTtsChapterSync,
  locateTtsPosition,
  saveTtsState,
  deleteTtsCache,
  buildTtsAudioUrl: (itemId: string, chapterIdx: number, voiceId?: string | null) =>
    `/api/internal/tts-proxy/content-items/${itemId}/tts/chapters/${chapterIdx}/audio${
      voiceId ? `?voice_id=${encodeURIComponent(voiceId)}` : ''
    }`,
  isTtsQuotaExceededError: (error: unknown) =>
    error instanceof ApiError &&
    error.status === 409 &&
    error.code === 'tts_quota_exceeded',
}));

import { TtsMiniPlayer } from '@/components/reader/tts-mini-player';
import type { TtsConfig } from '@/lib/types/tts';

const SAMPLE_CONFIG: TtsConfig = {
  enabled: true,
  provider: 'google_chirp3_hd',
  model: 'chirp3-hd',
  month_key: '2026-12',
  monthly_chars_used: 180_000,
  monthly_char_limit: 950_000,
  voices_by_language: {
    'ru-RU': [
      {
        voice_id: 'ru-RU-Chirp3-HD-Aoede',
        language_code: 'ru-RU',
        display_name: 'Aoede',
        gender: 'FEMALE',
      },
    ],
    'en-US': [
      {
        voice_id: 'en-US-Chirp3-HD-Puck',
        language_code: 'en-US',
        display_name: 'Puck',
        gender: 'MALE',
      },
    ],
  },
};

describe('TtsMiniPlayer', () => {
  const setActionHandler = vi.fn();
  const setPositionState = vi.fn();

  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);

    Object.defineProperty(globalThis.navigator, 'mediaSession', {
      configurable: true,
      value: {
        metadata: null,
        playbackState: 'none',
        setActionHandler,
        setPositionState,
      },
    });

    getTtsStatus.mockResolvedValue({
      enabled: true,
      content_item_id: 'item-1',
      provider: 'google_chirp3_hd',
      language: 'ru-RU',
      selected_voice_id: 'ru-RU-Chirp3-HD-Aoede',
      has_cache: false,
      chapters: [
        { chapter_idx: 0, title: 'Глава 1', char_count: 1200, status: 'pending', duration_ms: null },
        { chapter_idx: 1, title: 'Глава 2', char_count: 1500, status: 'pending', duration_ms: null },
      ],
      playback_state: null,
      monthly_chars_used: 180_000,
      monthly_char_limit: 950_000,
    });

    getTtsChapterSync.mockResolvedValue({
      content_item_id: 'item-1',
      chapter_idx: 0,
      voice_id: 'ru-RU-Chirp3-HD-Aoede',
      entries: [
        { paragraph_idx: 0, start_ms: 0, end_ms: 5000 },
        { paragraph_idx: 1, start_ms: 5350, end_ms: 10000 },
      ],
    });

    saveTtsState.mockResolvedValue({
      provider: 'google_chirp3_hd',
      voice_id: 'ru-RU-Chirp3-HD-Aoede',
      playback_rate: 1,
      chapter_idx: 0,
      position_ms: 0,
      paragraph_idx: 0,
      updated_at: '2026-12-26T09:00:00Z',
    });

    locateTtsPosition.mockResolvedValue({
      content_item_id: 'item-1',
      chapter_idx: 0,
      paragraph_idx: 0,
      chapter_fraction: 0,
      match_strategy: 'default',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('shows over-quota confirmation dialog on 409 and retries with allowOverQuota=true', async () => {
    prepareTtsChapter
      .mockRejectedValueOnce(
        new ApiError(409, 'Лимит превышен', 'tts_quota_exceeded', {
          chars_required: 12000,
          chars_used: 945000,
          chars_remaining: 5000,
          monthly_limit: 950000,
          estimated_cost_usd: 0.21,
        }),
      )
      .mockResolvedValueOnce({
        content_item_id: 'item-1',
        chapter_idx: 0,
        voice_id: 'ru-RU-Chirp3-HD-Aoede',
        language: 'ru-RU',
        status: 'ready',
        cached: false,
        duration_ms: 10_000,
        chars_billed: 12000,
        estimated_cost_usd: 0.21,
        monthly_chars_used: 957000,
        monthly_char_limit: 950000,
      });

    render(
      <TtsMiniPlayer
        contentItemId="item-1"
        bookTitle="Война и мир"
        ttsConfig={SAMPLE_CONFIG}
        jumpRequest={null}
        onActiveParagraphChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Воспроизвести' })).not.toBeDisabled();
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Воспроизвести' }));
    });

    expect(await screen.findByText('Превышен месячный лимит')).toBeInTheDocument();
    expect(screen.getByText('~$0.21')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Продолжить озвучивание' }));
    });

    await waitFor(() => {
      expect(prepareTtsChapter).toHaveBeenNthCalledWith(2, 'item-1', 0, {
        voiceId: 'ru-RU-Chirp3-HD-Aoede',
        allowOverQuota: true,
      });
    });
  });

  it('auto-prefetches chapter N+1 at 50% playback and emits active paragraph updates', async () => {
    const onActiveParagraphChange = vi.fn();
    getTtsStatus.mockResolvedValue({
      enabled: true,
      content_item_id: 'item-1',
      provider: 'google_chirp3_hd',
      language: 'ru-RU',
      selected_voice_id: 'ru-RU-Chirp3-HD-Aoede',
      has_cache: true,
      chapters: [
        { chapter_idx: 0, title: 'Глава 1', char_count: 1200, status: 'ready', duration_ms: 10000 },
        { chapter_idx: 1, title: 'Глава 2', char_count: 1500, status: 'pending', duration_ms: null },
      ],
      playback_state: {
        provider: 'google_chirp3_hd',
        voice_id: 'ru-RU-Chirp3-HD-Aoede',
        playback_rate: 1,
        chapter_idx: 0,
        position_ms: 0,
        paragraph_idx: 0,
        updated_at: '2026-12-26T09:00:00Z',
      },
      monthly_chars_used: 180_000,
      monthly_char_limit: 950_000,
    });
    prepareTtsChapter.mockResolvedValue({
      content_item_id: 'item-1',
      chapter_idx: 1,
      voice_id: 'ru-RU-Chirp3-HD-Aoede',
      language: 'ru-RU',
      status: 'ready',
      cached: false,
      duration_ms: 12_000,
      chars_billed: 1500,
      estimated_cost_usd: 0,
      monthly_chars_used: 181_500,
      monthly_char_limit: 950_000,
    });

    const { container } = render(
      <TtsMiniPlayer
        contentItemId="item-1"
        bookTitle="Война и мир"
        ttsConfig={SAMPLE_CONFIG}
        jumpRequest={null}
        onActiveParagraphChange={onActiveParagraphChange}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(getTtsChapterSync).toHaveBeenCalledWith('item-1', 0, 'ru-RU-Chirp3-HD-Aoede');
    });

    expect(setActionHandler).toHaveBeenCalledWith('play', expect.any(Function));
    expect(setActionHandler).toHaveBeenCalledWith('pause', expect.any(Function));

    const audio = container.querySelector('audio') as HTMLAudioElement;
    Object.defineProperty(audio, 'duration', { configurable: true, value: 10 });
    Object.defineProperty(audio, 'currentTime', { configurable: true, value: 6, writable: true });

    await act(async () => {
      fireEvent.timeUpdate(audio);
    });

    expect(onActiveParagraphChange).toHaveBeenCalledWith(1);
    await waitFor(() => {
      expect(prepareTtsChapter).toHaveBeenCalledWith('item-1', 1, {
        voiceId: 'ru-RU-Chirp3-HD-Aoede',
        allowOverQuota: false,
      });
    });
  });

  it('locates current reader position and opens on that chapter and paragraph', async () => {
    locateTtsPosition.mockResolvedValue({
      content_item_id: 'item-1',
      chapter_idx: 1,
      paragraph_idx: 1,
      chapter_fraction: 0.5,
      match_strategy: 'excerpt',
    });
    prepareTtsChapter.mockResolvedValue({
      content_item_id: 'item-1',
      chapter_idx: 1,
      voice_id: 'ru-RU-Chirp3-HD-Aoede',
      language: 'ru-RU',
      status: 'ready',
      cached: false,
      duration_ms: 10_000,
      chars_billed: 1500,
      estimated_cost_usd: 0,
      monthly_chars_used: 181_500,
      monthly_char_limit: 950_000,
    });

    render(
      <TtsMiniPlayer
        contentItemId="item-1"
        bookTitle="Война и мир"
        ttsConfig={SAMPLE_CONFIG}
        initialReaderPosition={{
          excerpt: 'фрагмент второй главы',
          tocLabel: 'Глава 2',
          fraction: 0.65,
        }}
        jumpRequest={null}
        onActiveParagraphChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(locateTtsPosition).toHaveBeenCalledWith('item-1', {
        excerpt: 'фрагмент второй главы',
        toc_label: 'Глава 2',
        fraction: 0.65,
      });
    });

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: 'Глава для прослушивания' })).toHaveValue('1');
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Воспроизвести' }));
    });

    await waitFor(() => {
      expect(prepareTtsChapter).toHaveBeenCalledWith('item-1', 1, {
        voiceId: 'ru-RU-Chirp3-HD-Aoede',
        allowOverQuota: undefined,
      });
    });
  });
});
