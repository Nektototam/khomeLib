export type NoteKind = 'note' | 'highlight';

export type NoteLocator = Record<string, unknown>;

export type CreateNoteInput = {
  content_item_id: string;
  kind?: NoteKind;
  body: string;
  locator?: NoteLocator | null;
  source?: string | null;
};

export type NoteDto = {
  id: string;
  content_item_id: string;
  kind: NoteKind;
  body: string;
  locator: NoteLocator | null;
  source: string | null;
  created_at: string;
  updated_at: string;
};

export type NoteListResponse = {
  items: NoteDto[];
  total: number;
  limit: number;
  offset: number;
};
