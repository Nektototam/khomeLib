import {
  buildLyceumBookHref,
  buildLyceumPassageHref,
  type LyceumContext,
  type LyceumMode,
} from '@/lib/lyceum';
import type { AiChatResponse } from '@/lib/types/ai';
import type {
  LyceumTrailEntry,
  RecordLyceumTrailEntryInput,
} from '@/lib/types/personalization';

export const LYCEUM_TRAIL_UPDATED_EVENT = 'khome:lyceum-trail-updated';

export function notifyLyceumTrailUpdated(): void {
  if (typeof globalThis.window === 'undefined') {
    return;
  }

  globalThis.window.dispatchEvent(new Event(LYCEUM_TRAIL_UPDATED_EVENT));
}

export function buildLyceumTrailRecordInput(
  context: LyceumContext,
  question: string,
  response: AiChatResponse,
): RecordLyceumTrailEntryInput {
  const mode: LyceumMode = context.mode ?? (context.fragment ? 'passage' : 'book');

  return {
    mode,
    content_item_id: context.contentItemId,
    title: context.title,
    fragment: context.fragment,
    place_label: context.placeLabel,
    place_hint: context.placeHint,
    question: question.trim(),
    answer: response.content.trim(),
    source_titles: response.sources
      .map((source) => source.title.trim())
      .filter((title) => title.length > 0),
    source_session_id: response.session_id,
    source_message_id: response.message_id,
  };
}

export function buildLyceumTrailHref(entry: LyceumTrailEntry): string {
  if (entry.mode === 'passage' && entry.content_item_id && entry.fragment) {
    return buildLyceumPassageHref({
      contentItemId: entry.content_item_id,
      title: entry.title,
      fragment: entry.fragment,
      placeLabel: entry.place_label,
      placeHint: entry.place_hint,
    });
  }

  if (entry.content_item_id) {
    return buildLyceumBookHref({
      contentItemId: entry.content_item_id,
      title: entry.title,
    });
  }

  return '/lyceum';
}

export function formatLyceumTrailMode(mode: LyceumMode): string {
  return mode === 'passage' ? 'фрагмент' : 'книга';
}