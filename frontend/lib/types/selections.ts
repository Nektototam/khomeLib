export type AddSelectionInput = {
  content_item_id: string;
  note?: string | null;
  source?: string | null;
};

export type SelectionItemDto = {
  id: string;
  content_item_id: string;
  title: string | null;
  note: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
};

export type SelectionListResponse = {
  items: SelectionItemDto[];
  total: number;
  limit: number;
  offset: number;
};
