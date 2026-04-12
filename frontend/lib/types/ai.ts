export type AiSourceDto = {
  content_item_id: string;
  title: string;
  source_file_id: string | null;
  semantic_score: number | null;
  reason: string;
  snippet: string | null;
  locator: Record<string, unknown>;
};

export type LibraryChatRequest = {
  message: string;
  session_id?: string | null;
  filters?: Record<string, string[]>;
};

export type AiChatResponse = {
  session_id: string;
  message_id: string;
  role: string;
  content: string;
  sources: AiSourceDto[];
};
