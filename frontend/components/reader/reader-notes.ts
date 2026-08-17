import type { NoteDto, NoteLocator } from '@/lib/types/notes';
import type { ReaderCurrentPlace } from '@/lib/types/reader';

import type { ReaderSelectionSnapshot } from './reader-selection';

export const READER_HIGHLIGHT_SAVED_FEEDBACK = 'Выделение сохранено в заметках.';
export const READER_NOTE_SAVED_FEEDBACK = 'Заметка сохранена.';

export function buildNoteLocatorFromSelection(
  currentPlace: ReaderCurrentPlace | null,
  selection: Pick<ReaderSelectionSnapshot, 'label' | 'fullText'> | null,
): NoteLocator {
  return {
    ...(currentPlace?.anchorId ? { anchor_id: currentPlace.anchorId } : {}),
    ...(currentPlace?.label ? { place_label: currentPlace.label } : {}),
    ...(selection?.label ? { quote: selection.label } : {}),
  };
}

export function buildNoteHref(basePath: string, note: NoteDto): string {
  const anchorId = note.locator?.anchor_id;
  if (typeof anchorId === 'string' && anchorId.trim()) {
    return `#${anchorId.trim()}`;
  }

  return basePath;
}
