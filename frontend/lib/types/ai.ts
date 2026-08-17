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
// Identity comes from the authenticated session (A.1) — never from the body.
export type ConversationalChatRequest = {
  message: string;
  conversation_id?: string | null;
  replace?: 'none' | 'assistant' | 'exchange';
};

// Honest knowledge-level marker (E.1): how deeply the system actually knows a source.
export type KnowledgeLevel = 'personal_read' | 'personal_owned' | 'ondemand' | 'metadata_only';

export type ConversationalSourceDto = {
  title?: string;
  content_item_id?: string;
  knowledge_level?: KnowledgeLevel;
  locator?: Record<string, unknown>;
  [key: string]: unknown;
};

export type ConversationalChatResponse = {
  conversation_id: string;
  user_message: string;
  assistant_response: string;
  sources: ConversationalSourceDto[];
  suggested_actions: Record<string, unknown>[];
  retrieval_trace?: Record<string, unknown> | null;
};

// Server-authoritative conversation history read API (A.3 / D.4).
export type ConversationSummaryDto = {
  id: string;
  title?: string | null;
  content_item_id?: string | null;
  turn_count: number;
  created_at: string;
  updated_at: string;
  last_activity_at: string;
};

export type ConversationListResponse = {
  items: ConversationSummaryDto[];
  total: number;
  limit: number;
  offset: number;
};

export type ConversationTurnDto = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ConversationalSourceDto[] | null;
  created_at: string;
};

export type ConversationDetailResponse = {
  id: string;
  title?: string | null;
  content_item_id?: string | null;
  created_at: string;
  updated_at: string;
  last_activity_at: string;
  turns: ConversationTurnDto[];
  total_turns: number;
  limit: number;
  offset: number;
};
