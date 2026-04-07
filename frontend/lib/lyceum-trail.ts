import {
  buildLyceumBookHref,
  buildLyceumPassageHref,
  type LyceumContext,
  type LyceumMode,
} from '@/lib/lyceum';
import type { AiChatResponse } from '@/lib/types/ai';

export type LyceumTrailEntry = {
  id: string;
  mode: LyceumMode;
  contentItemId: string | null;
  title: string | null;
  fragment: string | null;
  placeLabel: string | null;
  placeHint: string | null;
  question: string;
  answer: string;
  sourceTitles: string[];
  createdAt: string;
  sessionId: string | null;
  messageId: string;
};

export type LyceumTrailSnapshot = {
  recent: LyceumTrailEntry[];
  saved: LyceumTrailEntry[];
};

export const LYCEUM_TRAIL_STORAGE_KEY = 'khome.lyceum.trail.v1';
export const LYCEUM_TRAIL_UPDATED_EVENT = 'khome:lyceum-trail-updated';

const MAX_RECENT_ENTRIES = 12;
const MAX_SAVED_ENTRIES = 24;

function getStorage(): Storage | null {
  if (typeof globalThis.window === 'undefined') {
    return null;
  }

  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeNullableString(value: unknown): string | null {
  return isNonEmptyString(value) ? value.trim() : null;
}

function parseTrailEntry(value: unknown): LyceumTrailEntry | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  const mode = candidate.mode;
  const id = normalizeNullableString(candidate.id);
  const question = normalizeNullableString(candidate.question);
  const answer = normalizeNullableString(candidate.answer);
  const createdAt = normalizeNullableString(candidate.createdAt);
  const messageId = normalizeNullableString(candidate.messageId);

  if (!id || !question || !answer || !createdAt || !messageId) {
    return null;
  }

  if (mode !== 'book' && mode !== 'passage') {
    return null;
  }

  const sourceTitles = Array.isArray(candidate.sourceTitles)
    ? candidate.sourceTitles.filter(isNonEmptyString).map((item) => item.trim())
    : [];

  return {
    id,
    mode,
    contentItemId: normalizeNullableString(candidate.contentItemId),
    title: normalizeNullableString(candidate.title),
    fragment: normalizeNullableString(candidate.fragment),
    placeLabel: normalizeNullableString(candidate.placeLabel),
    placeHint: normalizeNullableString(candidate.placeHint),
    question,
    answer,
    sourceTitles,
    createdAt,
    sessionId: normalizeNullableString(candidate.sessionId),
    messageId,
  };
}

function sanitizeEntries(value: unknown, limit: number): LyceumTrailEntry[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const entries = value
    .map(parseTrailEntry)
    .filter((entry): entry is LyceumTrailEntry => entry !== null)
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));

  const uniqueEntries = new Map<string, LyceumTrailEntry>();
  for (const entry of entries) {
    if (!uniqueEntries.has(entry.id)) {
      uniqueEntries.set(entry.id, entry);
    }
  }

  return Array.from(uniqueEntries.values()).slice(0, limit);
}

function notifyTrailUpdated(): void {
  if (typeof globalThis.window === 'undefined') {
    return;
  }

  globalThis.window.dispatchEvent(new Event(LYCEUM_TRAIL_UPDATED_EVENT));
}

function writeSnapshot(snapshot: LyceumTrailSnapshot): LyceumTrailSnapshot {
  const storage = getStorage();
  if (!storage) {
    return snapshot;
  }

  try {
    storage.setItem(LYCEUM_TRAIL_STORAGE_KEY, JSON.stringify(snapshot));
    notifyTrailUpdated();
  } catch {
    return snapshot;
  }

  return snapshot;
}

export function readLyceumTrailSnapshot(): LyceumTrailSnapshot {
  const storage = getStorage();
  if (!storage) {
    return { recent: [], saved: [] };
  }

  try {
    const rawValue = storage.getItem(LYCEUM_TRAIL_STORAGE_KEY);
    if (!rawValue) {
      return { recent: [], saved: [] };
    }

    const parsed = JSON.parse(rawValue) as Record<string, unknown>;
    return {
      recent: sanitizeEntries(parsed.recent, MAX_RECENT_ENTRIES),
      saved: sanitizeEntries(parsed.saved, MAX_SAVED_ENTRIES),
    };
  } catch {
    return { recent: [], saved: [] };
  }
}

export function buildLyceumTrailEntry(
  context: LyceumContext,
  question: string,
  response: AiChatResponse,
): LyceumTrailEntry {
  const mode: LyceumMode = context.mode ?? (context.fragment ? 'passage' : 'book');

  return {
    id: response.message_id,
    mode,
    contentItemId: context.contentItemId,
    title: context.title,
    fragment: context.fragment,
    placeLabel: context.placeLabel,
    placeHint: context.placeHint,
    question: question.trim(),
    answer: response.content.trim(),
    sourceTitles: response.sources
      .map((source) => source.title.trim())
      .filter((title) => title.length > 0),
    createdAt: new Date().toISOString(),
    sessionId: response.session_id,
    messageId: response.message_id,
  };
}

export function isLyceumTrailEntrySaved(entryId: string): boolean {
  return readLyceumTrailSnapshot().saved.some((entry) => entry.id === entryId);
}

export function appendRecentLyceumTrailEntry(entry: LyceumTrailEntry): LyceumTrailSnapshot {
  const snapshot = readLyceumTrailSnapshot();
  return writeSnapshot({
    recent: sanitizeEntries(
      [entry, ...snapshot.recent.filter((item) => item.id !== entry.id)],
      MAX_RECENT_ENTRIES,
    ),
    saved: snapshot.saved,
  });
}

export function saveLyceumTrailEntry(entry: LyceumTrailEntry): LyceumTrailSnapshot {
  const snapshot = readLyceumTrailSnapshot();
  return writeSnapshot({
    recent: sanitizeEntries(
      [entry, ...snapshot.recent.filter((item) => item.id !== entry.id)],
      MAX_RECENT_ENTRIES,
    ),
    saved: sanitizeEntries(
      [entry, ...snapshot.saved.filter((item) => item.id !== entry.id)],
      MAX_SAVED_ENTRIES,
    ),
  });
}

export function removeSavedLyceumTrailEntry(entryId: string): LyceumTrailSnapshot {
  const snapshot = readLyceumTrailSnapshot();
  return writeSnapshot({
    recent: snapshot.recent,
    saved: snapshot.saved.filter((entry) => entry.id !== entryId),
  });
}

export function buildLyceumTrailHref(entry: LyceumTrailEntry): string {
  if (entry.mode === 'passage' && entry.contentItemId && entry.fragment) {
    return buildLyceumPassageHref({
      contentItemId: entry.contentItemId,
      title: entry.title,
      fragment: entry.fragment,
      placeLabel: entry.placeLabel,
      placeHint: entry.placeHint,
    });
  }

  if (entry.contentItemId) {
    return buildLyceumBookHref({
      contentItemId: entry.contentItemId,
      title: entry.title,
    });
  }

  return '/lyceum';
}

export function formatLyceumTrailMode(mode: LyceumMode): string {
  return mode === 'passage' ? 'фрагмент' : 'книга';
}