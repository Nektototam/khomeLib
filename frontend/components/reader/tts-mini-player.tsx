'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import {
  buildTtsAudioUrl,
  getTtsChapterSync,
  getTtsStatus,
  isTtsQuotaExceededError,
  locateTtsPosition,
  prepareTtsChapter,
  saveTtsState,
} from '@/lib/api/tts';
import type {
  TtsBookStatus,
  TtsConfig,
  TtsQuotaExceededDetails,
  TtsSyncEntry,
  TtsVoice,
} from '@/lib/types/tts';

import { TtsQuotaDialog } from './tts-quota-dialog';
import {
  findActiveParagraphIndex,
  findStartMsForParagraph,
  formatAudioTime,
  formatQuotaCompact,
} from './tts-sync';

export type TtsReaderPosition = {
  excerpt?: string | null;
  tocLabel?: string | null;
  fraction?: number | null;
};

export type TtsJumpRequest = {
  token: number;
  chapterIdx?: number;
  paragraphIdx?: number;
  excerpt?: string | null;
  tocLabel?: string | null;
  fraction?: number | null;
  autoPlay?: boolean;
};

type TtsMiniPlayerProps = Readonly<{
  contentItemId: string;
  bookTitle: string;
  ttsConfig: TtsConfig;
  initialReaderPosition?: TtsReaderPosition | null;
  jumpRequest: TtsJumpRequest | null;
  onActiveParagraphChange: (paragraphIdx: number | null) => void;
  onCacheChange?: (hasCache: boolean) => void;
  onQuotaUpdate?: (charsUsed: number, charLimit: number) => void;
  onClose: () => void;
}>;

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const STATE_SAVE_INTERVAL_MS = 10_000;
const SKIP_SECONDS = 15;
const LANGUAGE_LABELS: Record<string, string> = {
  'ru-RU': 'Русский',
  'en-US': 'English',
  'es-ES': 'Español',
  'de-DE': 'Deutsch',
};

function orderVoiceGroups(
  voicesByLanguage: Record<string, TtsVoice[]>,
  preferredLanguage: string,
): Array<[string, TtsVoice[]]> {
  const entries = Object.entries(voicesByLanguage).filter(([, list]) => list.length > 0);
  return entries.sort(([langA], [langB]) => {
    if (langA === preferredLanguage && langB !== preferredLanguage) return -1;
    if (langB === preferredLanguage && langA !== preferredLanguage) return 1;
    return langA.localeCompare(langB);
  });
}

export function TtsMiniPlayer({
  contentItemId,
  bookTitle,
  ttsConfig,
  initialReaderPosition = null,
  jumpRequest,
  onActiveParagraphChange,
  onCacheChange,
  onQuotaUpdate,
  onClose,
}: TtsMiniPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSaveTimeRef = useRef<number>(0);
  const prefetchedKeysRef = useRef<Set<string>>(new Set());
  const pendingSeekMsRef = useRef<number | null>(null);
  const pendingSeekParagraphRef = useRef<number | null>(null);
  const pendingAutoPlayRef = useRef<boolean>(false);
  const handledJumpTokenRef = useRef<number>(0);

  const [status, setStatus] = useState<TtsBookStatus | null>(null);
  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [voiceId, setVoiceId] = useState<string>('');
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [syncEntries, setSyncEntries] = useState<TtsSyncEntry[]>([]);

  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [quotaUsed, setQuotaUsed] = useState(ttsConfig.monthly_chars_used);
  const [quotaLimit, setQuotaLimit] = useState(ttsConfig.monthly_char_limit);
  const [quotaPrompt, setQuotaPrompt] = useState<{
    chapterIdx: number;
    voiceId: string;
    details: TtsQuotaExceededDetails;
    autoPlay: boolean;
  } | null>(null);

  const voiceGroups = useMemo(
    () => orderVoiceGroups(ttsConfig.voices_by_language, status?.language ?? 'ru-RU'),
    [status?.language, ttsConfig.voices_by_language],
  );

  const chapters = useMemo(() => status?.chapters ?? [], [status?.chapters]);
  const activeChapter = chapters[chapterIdx] ?? null;

  const persistState = useCallback(
    (
      overrides?: Partial<{
        chapterIdx: number;
        positionMs: number;
        paragraphIdx: number;
        voiceId: string;
        playbackRate: number;
      }>,
      options?: { keepalive?: boolean },
    ) => {
      const targetChapter = overrides?.chapterIdx ?? chapterIdx;
      const targetMs = Math.max(0, Math.round(overrides?.positionMs ?? currentMs));
      const targetParagraph =
        overrides?.paragraphIdx ?? findActiveParagraphIndex(syncEntries, targetMs) ?? 0;
      const targetVoice = overrides?.voiceId ?? voiceId;
      const targetRate = overrides?.playbackRate ?? playbackRate;

      lastSaveTimeRef.current = Date.now();
      void saveTtsState(
        contentItemId,
        {
          provider: ttsConfig.provider,
          voice_id: targetVoice || null,
          playback_rate: targetRate,
          chapter_idx: targetChapter,
          position_ms: targetMs,
          paragraph_idx: targetParagraph,
        },
        options,
      ).catch((error) => {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
        }
      });
    },
    [chapterIdx, contentItemId, currentMs, playbackRate, syncEntries, ttsConfig.provider, voiceId],
  );

  const loadAndPrepareChapter = useCallback(
    async (
      targetChapterIdx: number,
      targetVoiceId: string,
      options?: {
        allowOverQuota?: boolean;
        autoPlay?: boolean;
        seekMs?: number | null;
        seekParagraphIdx?: number | null;
      },
    ) => {
      if (!targetVoiceId) {
        setErrorMessage('Нет доступных голосов для озвучивания.');
        return;
      }

      setErrorMessage(null);
      setIsPreparing(true);
      try {
        const prepared = await prepareTtsChapter(contentItemId, targetChapterIdx, {
          voiceId: targetVoiceId,
          allowOverQuota: options?.allowOverQuota,
        });

        setQuotaUsed(prepared.monthly_chars_used);
        setQuotaLimit(prepared.monthly_char_limit);
        onQuotaUpdate?.(prepared.monthly_chars_used, prepared.monthly_char_limit);
        onCacheChange?.(true);

        setStatus((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            has_cache: true,
            chapters: prev.chapters.map((ch) =>
              ch.chapter_idx === targetChapterIdx
                ? { ...ch, status: 'ready', duration_ms: prepared.duration_ms }
                : ch,
            ),
          };
        });

        const sync = await getTtsChapterSync(contentItemId, targetChapterIdx, targetVoiceId);
        setSyncEntries(sync.entries);
        setChapterIdx(targetChapterIdx);
        setVoiceId(targetVoiceId);
        setDurationMs(prepared.duration_ms);

        let initialSeekMs = options?.seekMs ?? null;
        if (initialSeekMs === null && typeof options?.seekParagraphIdx === 'number') {
          initialSeekMs = findStartMsForParagraph(sync.entries, options.seekParagraphIdx);
        }

        pendingSeekMsRef.current = initialSeekMs;
        pendingSeekParagraphRef.current = options?.seekParagraphIdx ?? null;
        pendingAutoPlayRef.current = Boolean(options?.autoPlay);

        const nextUrl = buildTtsAudioUrl(contentItemId, targetChapterIdx, targetVoiceId);
        setAudioSrc(nextUrl);

        // If same URL was already loaded, apply seek/play directly.
        const audio = audioRef.current;
        if (audio && audio.getAttribute('src') === nextUrl) {
          if (initialSeekMs !== null) {
            audio.currentTime = Math.max(0, initialSeekMs / 1000);
            setCurrentMs(initialSeekMs);
            onActiveParagraphChange(findActiveParagraphIndex(sync.entries, initialSeekMs));
            pendingSeekMsRef.current = null;
            pendingSeekParagraphRef.current = null;
          }
          if (options?.autoPlay) {
            pendingAutoPlayRef.current = false;
            await audio.play().catch(() => undefined);
          }
        }
      } catch (error) {
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }
        if (isTtsQuotaExceededError(error)) {
          setQuotaPrompt({
            chapterIdx: targetChapterIdx,
            voiceId: targetVoiceId,
            details: error.details,
            autoPlay: Boolean(options?.autoPlay),
          });
          return;
        }
        setErrorMessage(
          error instanceof Error ? error.message : 'Не удалось подготовить аудио главы.',
        );
      } finally {
        setIsPreparing(false);
      }
    },
    [contentItemId, onActiveParagraphChange, onCacheChange, onQuotaUpdate],
  );

  // Hydrate book TTS status on mount
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      setIsLoadingStatus(true);
      setErrorMessage(null);
      try {
        const bookStatus = await getTtsStatus(contentItemId);
        if (cancelled) return;
        setStatus(bookStatus);
        setQuotaUsed(bookStatus.monthly_chars_used);
        setQuotaLimit(bookStatus.monthly_char_limit);
        onCacheChange?.(bookStatus.has_cache);

        const saved = bookStatus.playback_state;
        const resolvedVoice =
          saved?.voice_id ??
          bookStatus.selected_voice_id ??
          ttsConfig.voices_by_language[bookStatus.language]?.[0]?.voice_id ??
          Object.values(ttsConfig.voices_by_language).flat()[0]?.voice_id ??
          '';
        const maxChapterIdx = Math.max(0, bookStatus.chapters.length - 1);
        const hasReaderPos = Boolean(
          initialReaderPosition?.excerpt?.trim() ||
            initialReaderPosition?.tocLabel?.trim() ||
            (typeof initialReaderPosition?.fraction === 'number' &&
              initialReaderPosition.fraction > 0.005),
        );

        let located: Awaited<ReturnType<typeof locateTtsPosition>> | null = null;
        if (hasReaderPos) {
          try {
            located = await locateTtsPosition(contentItemId, {
              excerpt: initialReaderPosition?.excerpt ?? null,
              toc_label: initialReaderPosition?.tocLabel ?? null,
              fraction: initialReaderPosition?.fraction ?? null,
            });
          } catch {
            located = null;
          }
        }
        if (cancelled) return;

        const useLocated = Boolean(located && located.match_strategy !== 'default');
        const resolvedChapter = useLocated && located
          ? Math.min(Math.max(0, located.chapter_idx), maxChapterIdx)
          : Math.min(saved?.chapter_idx ?? 0, maxChapterIdx);
        const resolvedRate = saved?.playback_rate ?? 1;

        setVoiceId(resolvedVoice);
        setChapterIdx(resolvedChapter);
        setPlaybackRate(resolvedRate);

        if (useLocated && located) {
          pendingSeekParagraphRef.current = located.paragraph_idx;
          pendingSeekMsRef.current = null;
          setCurrentMs(0);
        } else {
          pendingSeekParagraphRef.current = null;
          pendingSeekMsRef.current = saved?.position_ms ?? 0;
          setCurrentMs(saved?.position_ms ?? 0);
        }

        const chapterMeta = bookStatus.chapters[resolvedChapter];
        if (chapterMeta?.status === 'ready' && resolvedVoice) {
          const sync = await getTtsChapterSync(contentItemId, resolvedChapter, resolvedVoice);
          if (cancelled) return;
          setSyncEntries(sync.entries);
          const resolvedDuration = chapterMeta.duration_ms ?? 0;
          setDurationMs(resolvedDuration);
          if (useLocated && located) {
            const locatedMs =
              findStartMsForParagraph(sync.entries, located.paragraph_idx) ??
              Math.round(resolvedDuration * located.chapter_fraction);
            pendingSeekMsRef.current = locatedMs;
            setCurrentMs(locatedMs);
          } else {
            pendingSeekMsRef.current = saved?.position_ms ?? 0;
          }
          setAudioSrc(buildTtsAudioUrl(contentItemId, resolvedChapter, resolvedVoice));
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }
        setErrorMessage(
          error instanceof Error ? error.message : 'Не удалось загрузить состояние озвучивания.',
        );
      } finally {
        if (!cancelled) {
          setIsLoadingStatus(false);
        }
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [
    contentItemId,
    initialReaderPosition?.excerpt,
    initialReaderPosition?.fraction,
    initialReaderPosition?.tocLabel,
    onCacheChange,
    ttsConfig.voices_by_language,
  ]);

  // Handle "Слушать с этого места" jump requests
  useEffect(() => {
    if (
      !jumpRequest ||
      isLoadingStatus ||
      !status ||
      !voiceId ||
      handledJumpTokenRef.current === jumpRequest.token
    ) {
      return;
    }
    handledJumpTokenRef.current = jumpRequest.token;

    const runJump = async () => {
      let targetChapter = Math.min(
        Math.max(0, jumpRequest.chapterIdx ?? chapterIdx),
        Math.max(0, status.chapters.length - 1),
      );
      let targetParagraph: number | null =
        typeof jumpRequest.paragraphIdx === 'number' ? jumpRequest.paragraphIdx : null;

      const needsLocate = Boolean(
        jumpRequest.excerpt?.trim() ||
          jumpRequest.tocLabel?.trim() ||
          (typeof jumpRequest.fraction === 'number' && jumpRequest.fraction > 0.005),
      );
      if (needsLocate) {
        try {
          const located = await locateTtsPosition(contentItemId, {
            excerpt: jumpRequest.excerpt ?? null,
            toc_label: jumpRequest.tocLabel ?? null,
            fraction: jumpRequest.fraction ?? null,
          });
          if (located.match_strategy !== 'default') {
            targetChapter = Math.min(
              Math.max(0, located.chapter_idx),
              Math.max(0, status.chapters.length - 1),
            );
            targetParagraph = located.paragraph_idx;
          }
        } catch {
          // Fall back to direct chapter/paragraph values if locate fails.
        }
      }

      await loadAndPrepareChapter(targetChapter, voiceId, {
        autoPlay: jumpRequest.autoPlay ?? true,
        seekParagraphIdx: targetParagraph,
      });
    };

    void runJump();
  }, [
    chapterIdx,
    contentItemId,
    isLoadingStatus,
    jumpRequest,
    loadAndPrepareChapter,
    status,
    voiceId,
  ]);

  // Sync playbackRate onto <audio> element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioSrc]);

  // Flush playback state when tab is hidden or closing
  useEffect(() => {
    const handleFlush = () => {
      if (audioRef.current && isPlaying) {
        persistState({ positionMs: audioRef.current.currentTime * 1000 }, { keepalive: true });
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleFlush();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    globalThis.window?.addEventListener('pagehide', handleFlush);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      globalThis.window?.removeEventListener('pagehide', handleFlush);
      onActiveParagraphChange(null);
    };
  }, [isPlaying, onActiveParagraphChange, persistState]);

  const handleTogglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audioSrc) {
      await loadAndPrepareChapter(chapterIdx, voiceId, {
        autoPlay: true,
        seekMs: currentMs > 0 ? currentMs : null,
        seekParagraphIdx: pendingSeekParagraphRef.current,
      });
      return;
    }
    if (!audio) return;
    if (audio.paused) {
      await audio.play().catch((error) => {
        setErrorMessage(
          error instanceof Error ? error.message : 'Не удалось начать воспроизведение.',
        );
      });
    } else {
      audio.pause();
    }
  }, [audioSrc, chapterIdx, currentMs, loadAndPrepareChapter, voiceId]);

  const handleSeekMs = useCallback(
    (nextMs: number) => {
      const clampedMs = Math.max(0, durationMs > 0 ? Math.min(nextMs, durationMs) : nextMs);
      setCurrentMs(clampedMs);
      if (audioRef.current) {
        audioRef.current.currentTime = clampedMs / 1000;
      }
      const nextParagraph = findActiveParagraphIndex(syncEntries, clampedMs);
      onActiveParagraphChange(nextParagraph);
      persistState({ positionMs: clampedMs, paragraphIdx: nextParagraph ?? 0 });
    },
    [durationMs, onActiveParagraphChange, persistState, syncEntries],
  );

  const handleSkip = useCallback(
    (deltaSeconds: number) => {
      const baseMs = audioRef.current ? audioRef.current.currentTime * 1000 : currentMs;
      handleSeekMs(baseMs + deltaSeconds * 1000);
    },
    [currentMs, handleSeekMs],
  );

  const handleChapterChange = useCallback(
    (nextChapterIdx: number) => {
      if (nextChapterIdx === chapterIdx && audioSrc) {
        return;
      }
      void loadAndPrepareChapter(nextChapterIdx, voiceId, { autoPlay: isPlaying, seekMs: 0 });
    },
    [audioSrc, chapterIdx, isPlaying, loadAndPrepareChapter, voiceId],
  );

  const handleVoiceChange = useCallback(
    (nextVoiceId: string) => {
      setVoiceId(nextVoiceId);
      persistState({ voiceId: nextVoiceId, positionMs: 0, paragraphIdx: 0 });
      void loadAndPrepareChapter(chapterIdx, nextVoiceId, {
        autoPlay: isPlaying,
        seekMs: 0,
      });
    },
    [chapterIdx, isPlaying, loadAndPrepareChapter, persistState],
  );

  const handleRateChange = useCallback(
    (nextRate: number) => {
      setPlaybackRate(nextRate);
      if (audioRef.current) {
        audioRef.current.playbackRate = nextRate;
      }
      persistState({ playbackRate: nextRate });
    },
    [persistState],
  );

  const maybePrefetchNextChapter = useCallback(
    (positionMs: number, totalMs: number) => {
      if (!voiceId || totalMs <= 0 || positionMs / totalMs < 0.5) {
        return;
      }
      const nextIdx = chapterIdx + 1;
      const nextChapter = chapters[nextIdx];
      if (!nextChapter || nextChapter.status === 'ready') {
        return;
      }
      const prefetchKey = `${contentItemId}:${nextIdx}:${voiceId}`;
      if (prefetchedKeysRef.current.has(prefetchKey)) {
        return;
      }
      prefetchedKeysRef.current.add(prefetchKey);
      void prepareTtsChapter(contentItemId, nextIdx, {
        voiceId,
        allowOverQuota: false,
      })
        .then((prepared) => {
          setQuotaUsed(prepared.monthly_chars_used);
          setQuotaLimit(prepared.monthly_char_limit);
          onQuotaUpdate?.(prepared.monthly_chars_used, prepared.monthly_char_limit);
          setStatus((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              chapters: prev.chapters.map((ch) =>
                ch.chapter_idx === nextIdx
                  ? { ...ch, status: 'ready', duration_ms: prepared.duration_ms }
                  : ch,
              ),
            };
          });
        })
        .catch(() => {
          // Silent prefetch failure — user will see errors/quota prompt when actually opening N+1.
        });
    },
    [chapterIdx, chapters, contentItemId, onQuotaUpdate, voiceId],
  );

  // Configure Media Session API for iOS/Android lock-screen & headphone controls
  useEffect(() => {
    const mediaSession = globalThis.navigator?.mediaSession;
    if (!mediaSession) {
      return;
    }

    if (typeof globalThis.MediaMetadata === 'function') {
      mediaSession.metadata = new globalThis.MediaMetadata({
        title: activeChapter?.title || bookTitle,
        artist: bookTitle,
        album: 'Аристотель',
      });
    }

    mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported actions in older browsers.
      }
    };

    safeSetHandler('play', () => void handleTogglePlay());
    safeSetHandler('pause', () => {
      audioRef.current?.pause();
    });
    safeSetHandler('seekbackward', () => handleSkip(-SKIP_SECONDS));
    safeSetHandler('seekforward', () => handleSkip(SKIP_SECONDS));
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        handleSeekMs(details.seekTime * 1000);
      }
    });
    safeSetHandler('previoustrack', chapterIdx > 0 ? () => handleChapterChange(chapterIdx - 1) : null);
    safeSetHandler(
      'nexttrack',
      chapterIdx < chapters.length - 1 ? () => handleChapterChange(chapterIdx + 1) : null,
    );

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('seekbackward', null);
      safeSetHandler('seekforward', null);
      safeSetHandler('seekto', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
    };
  }, [
    activeChapter?.title,
    bookTitle,
    chapterIdx,
    chapters.length,
    handleChapterChange,
    handleSeekMs,
    handleSkip,
    handleTogglePlay,
    isPlaying,
  ]);

  const handleTimeUpdate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const posMs = Math.round(audio.currentTime * 1000);
    const totalMs =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.round(audio.duration * 1000)
        : durationMs;
    setCurrentMs(posMs);
    if (totalMs > 0 && totalMs !== durationMs) {
      setDurationMs(totalMs);
    }

    const activeParagraph = findActiveParagraphIndex(syncEntries, posMs);
    onActiveParagraphChange(activeParagraph);
    maybePrefetchNextChapter(posMs, totalMs);

    if (Date.now() - lastSaveTimeRef.current >= STATE_SAVE_INTERVAL_MS) {
      persistState({ positionMs: posMs, paragraphIdx: activeParagraph ?? 0 });
    }

    const mediaSession = globalThis.navigator?.mediaSession;
    if (mediaSession && typeof mediaSession.setPositionState === 'function' && totalMs > 0) {
      try {
        mediaSession.setPositionState({
          duration: totalMs / 1000,
          playbackRate,
          position: Math.min(totalMs / 1000, posMs / 1000),
        });
      } catch {
        // Ignore invalid Media Session position updates.
      }
    }
  }, [
    durationMs,
    maybePrefetchNextChapter,
    onActiveParagraphChange,
    persistState,
    playbackRate,
    syncEntries,
  ]);

  const handleLoadedMetadata = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      setDurationMs(Math.round(audio.duration * 1000));
    }
    audio.playbackRate = playbackRate;

    let seekMs = pendingSeekMsRef.current;
    if (seekMs === null && pendingSeekParagraphRef.current !== null) {
      seekMs = findStartMsForParagraph(syncEntries, pendingSeekParagraphRef.current);
    }
    if (seekMs !== null) {
      audio.currentTime = Math.max(0, seekMs / 1000);
      setCurrentMs(seekMs);
      onActiveParagraphChange(findActiveParagraphIndex(syncEntries, seekMs));
      pendingSeekMsRef.current = null;
      pendingSeekParagraphRef.current = null;
    }

    if (pendingAutoPlayRef.current) {
      pendingAutoPlayRef.current = false;
      void audio.play().catch(() => undefined);
    }
  }, [onActiveParagraphChange, playbackRate, syncEntries]);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    if (chapterIdx < chapters.length - 1) {
      void loadAndPrepareChapter(chapterIdx + 1, voiceId, { autoPlay: true, seekMs: 0 });
    } else {
      persistState({ positionMs: 0, paragraphIdx: 0 });
    }
  }, [chapterIdx, chapters.length, loadAndPrepareChapter, persistState, voiceId]);

  const handleQuotaConfirm = useCallback(async () => {
    if (!quotaPrompt) return;
    const prompt = quotaPrompt;
    setQuotaPrompt(null);
    await loadAndPrepareChapter(prompt.chapterIdx, prompt.voiceId, {
      allowOverQuota: true,
      autoPlay: prompt.autoPlay,
    });
  }, [loadAndPrepareChapter, quotaPrompt]);

  return (
    <aside
      aria-label="Аудиоплеер"
      className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-strong)] px-3 py-2.5 text-[var(--foreground)] sm:px-4"
      style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}
    >
      {/* Hidden audio element driven by React state & Media Session */}
      <audio
        ref={audioRef}
        src={audioSrc ?? undefined}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          setIsPlaying(false);
          if (audioRef.current) {
            persistState({ positionMs: audioRef.current.currentTime * 1000 });
          }
        }}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onError={() => {
          setIsPlaying(false);
          setErrorMessage('Не удалось загрузить аудиопоток главы.');
        }}
      />

      {errorMessage ? (
        <div
          role="alert"
          className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-[rgba(160,61,61,0.1)] px-3 py-1.5 text-xs text-[var(--danger)]"
        >
          <span>{errorMessage}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setErrorMessage(null)}
            className="h-7 px-2 text-xs"
          >
            Скрыть
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        {/* Progress scrubber */}
        <div className="flex items-center gap-2.5">
          <span className="w-11 shrink-0 text-right text-xs text-[var(--muted)] tabular-nums">
            {formatAudioTime(currentMs)}
          </span>
          <input
            type="range"
            aria-label="Позиция воспроизведения"
            min={0}
            max={Math.max(1, durationMs)}
            value={Math.min(currentMs, Math.max(1, durationMs))}
            disabled={!audioSrc || durationMs <= 0}
            onChange={(event) => handleSeekMs(Number(event.target.value))}
            className="h-2 min-w-0 flex-1 cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="w-11 shrink-0 text-xs text-[var(--muted)] tabular-nums">
            {formatAudioTime(durationMs)}
          </span>
        </div>

        {/* Transport & selector controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Назад на 15 секунд"
              title="Назад 15 с"
              disabled={!audioSrc}
              onClick={() => handleSkip(-SKIP_SECONDS)}
              className="h-11 w-11 p-0 sm:h-9 sm:w-9"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
              disabled={isLoadingStatus || isPreparing || !voiceId}
              onClick={() => void handleTogglePlay()}
              className="h-11 w-11 rounded-full p-0 sm:h-9 sm:w-9"
            >
              {isLoadingStatus || isPreparing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Вперёд на 15 секунд"
              title="Вперёд 15 с"
              disabled={!audioSrc}
              onClick={() => handleSkip(SKIP_SECONDS)}
              className="h-11 w-11 p-0 sm:h-9 sm:w-9"
            >
              <RotateCw className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
            {chapters.length > 0 ? (
              <Select
                aria-label="Глава для прослушивания"
                value={String(chapterIdx)}
                disabled={isPreparing}
                onChange={(event) => handleChapterChange(Number(event.target.value))}
                className="min-h-[36px] min-w-0 flex-1 px-3 py-1 text-xs"
              >
                {chapters.map((chapter) => (
                  <option key={chapter.chapter_idx} value={chapter.chapter_idx}>
                    {chapter.status === 'ready' ? '● ' : ''}
                    {chapter.title}
                  </option>
                ))}
              </Select>
            ) : null}

            {voiceGroups.length > 0 ? (
              <Select
                aria-label="Голос озвучивания"
                value={voiceId}
                disabled={isPreparing}
                onChange={(event) => handleVoiceChange(event.target.value)}
                className="min-h-[36px] w-auto max-w-[180px] px-3 py-1 text-xs"
              >
                {voiceGroups.map(([lang, voices]) => (
                  <optgroup key={lang} label={LANGUAGE_LABELS[lang] ?? lang}>
                    {voices.map((voice) => (
                      <option key={voice.voice_id} value={voice.voice_id}>
                        {voice.display_name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </Select>
            ) : null}

            <Select
              aria-label="Скорость воспроизведения"
              value={String(playbackRate)}
              onChange={(event) => handleRateChange(Number(event.target.value))}
              className="min-h-[36px] w-auto px-2.5 py-1 text-xs tabular-nums"
            >
              {PLAYBACK_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}×
                </option>
              ))}
            </Select>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span
              className="hidden text-xs text-[var(--muted)] tabular-nums sm:inline"
              title="Использование бесплатной месячной квоты озвучивания"
            >
              {formatQuotaCompact(quotaUsed, quotaLimit)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Закрыть аудиоплеер"
              onClick={() => {
                audioRef.current?.pause();
                onActiveParagraphChange(null);
                onClose();
              }}
              className="h-9 w-9 p-0"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <TtsQuotaDialog
        open={quotaPrompt !== null}
        details={quotaPrompt?.details ?? null}
        isSubmitting={isPreparing}
        onCancel={() => setQuotaPrompt(null)}
        onConfirm={() => void handleQuotaConfirm()}
      />
    </aside>
  );
}
