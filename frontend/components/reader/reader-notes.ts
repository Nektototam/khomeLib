import type { NoteDto, NoteLocator } from '@/lib/types/notes';
import type { ReaderLocator } from '@/lib/types/personalization';
import type { ReaderCurrentPlace } from '@/lib/types/reader';

export const READER_HIGHLIGHT_SAVED_FEEDBACK = 'Выделение сохранено в заметках.';
export const READER_NOTE_SAVED_FEEDBACK = 'Заметка сохранена.';

export type ReaderNoteSelectionInput = {
  label: string;
  fullText: string;
  cfi?: string | null;
};

export function buildNoteLocatorFromSelection(
  currentPlace: ReaderCurrentPlace | null,
  selection: ReaderNoteSelectionInput | null,
  preciseLocator?: ReaderLocator | null,
): NoteLocator {
  const cfi =
    (typeof selection?.cfi === 'string' && selection.cfi.trim()) ||
    (typeof preciseLocator?.cfi === 'string' && preciseLocator.cfi.trim()) ||
    null;
  const paragraphIndex =
    typeof preciseLocator?.paragraph_index === 'number' &&
    Number.isFinite(preciseLocator.paragraph_index)
      ? Math.trunc(preciseLocator.paragraph_index)
      : null;
  const charOffset =
    typeof preciseLocator?.char_offset === 'number' && Number.isFinite(preciseLocator.char_offset)
      ? Math.trunc(preciseLocator.char_offset)
      : null;

  return {
    ...(cfi ? { cfi } : {}),
    ...(currentPlace?.anchorId ? { anchor_id: currentPlace.anchorId } : {}),
    ...(currentPlace?.label ? { place_label: currentPlace.label } : {}),
    ...(selection?.label ? { quote: selection.label } : {}),
    ...(paragraphIndex !== null && paragraphIndex >= 0 ? { paragraph_index: paragraphIndex } : {}),
    ...(charOffset !== null && charOffset >= 0 ? { char_offset: charOffset } : {}),
  };
}

export function buildNoteHref(basePath: string, note: NoteDto): string {
  const cfi = note.locator?.cfi;
  if (typeof cfi === 'string' && cfi.trim()) {
    return `${basePath}${basePath.includes('?') ? '&' : '?'}cfi=${encodeURIComponent(cfi.trim())}`;
  }

  const anchorId = note.locator?.anchor_id;
  if (typeof anchorId === 'string' && anchorId.trim()) {
    return `#${anchorId.trim()}`;
  }

  return basePath;
}
