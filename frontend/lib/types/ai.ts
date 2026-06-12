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

// New conversational core types (spec 022)
export type ConversationalChatRequest = {
  user_id: string;
  message: string;
  conversation_history?: string[] | null;
};

export type ConversationalChatResponse = {
  user_message: string;
  assistant_response: string;
  sources: Record<string, unknown>[];
  suggested_actions: Record<string, unknown>[];
  retrieval_trace?: Record<string, unknown> | null;
};
