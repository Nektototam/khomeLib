import type { ConversationalSourceDto, KnowledgeLevel } from '@/lib/types/ai';
import type { NoteKind } from '@/lib/types/notes';

export const ONBOARDING_DISMISSED_KEY = 'aristotle_chat_onboarding_dismissed';

export type SuggestedAction = {
  type?: string;
  content_item_id?: string;
  locator?: unknown;
  text_snippet?: string;
  reason?: string;
  conversation_context?: string;
};

export type Message = {
  role: 'user' | 'assistant';
  content: string;
  sources?: ConversationalSourceDto[];
  suggested_actions?: SuggestedAction[];
  retrieval_trace?: Record<string, unknown> | null;
  ephemeral?: boolean;
};

// Shared opening line for a fresh thread (D.4 history is server-authoritative,
// so this greeting is presentation-only and never persisted).
export const GREETING_MESSAGE: Message = {
  role: 'assistant',
  ephemeral: true,
  content:
    'Привет! Я Аристотель — проводник по твоей библиотеке. Спрашивай о прочитанном, ищи связи, проси открыть отрывки. Личный контекст всегда в приоритете.',
};

export function dropLastAssistant(messages: Message[]): Message[] {
  const last = messages[messages.length - 1];
  if (last?.role === 'assistant' && !last.ephemeral) {
    return messages.slice(0, -1);
  }
  return messages;
}

export function dropLastExchange(messages: Message[]): Message[] {
  let next = dropLastAssistant(messages);
  const last = next[next.length - 1];
  if (last?.role === 'user') {
    next = next.slice(0, -1);
  }
  return next;
}

// E.1: honest, human-readable label for how deeply the system knows a source.
export const KNOWLEDGE_LEVEL_LABEL: Record<KnowledgeLevel, string> = {
  personal_read: 'Читали вместе',
  personal_owned: 'В вашей библиотеке',
  ondemand: 'Нашёл для вас',
  metadata_only: 'По описанию',
};

export type ActionMode = 'open_passage' | 'open_book' | 'note' | 'selection' | 'pending';

export const ACTION_META: Record<string, { label: string; mode: ActionMode; noteKind?: NoteKind }> = {
  open_passage: { label: 'Открыть отрывок', mode: 'open_passage' },
  open_book: { label: 'Открыть книгу', mode: 'open_book' },
  create_note: { label: 'Сохранить заметку', mode: 'note', noteKind: 'note' },
  highlight: { label: 'Выделить', mode: 'note', noteKind: 'highlight' },
  add_to_selection: { label: 'В подборку', mode: 'selection' },
};

export const PENDING_ACTION_HINT = 'Скоро — это действие пока недоступно';

export type PolyphonyTrace = {
  voice_count?: number;
  cross_book?: boolean;
  content_item_ids?: string[];
};

export type VoiceBlock = {
  content_item_id: string;
  title: string;
  knowledge_level?: KnowledgeLevel;
  locator?: Record<string, unknown>;
};

export const CHAT_ONBOARDING_EXAMPLES = [
  {
    label: 'Настроение: меланхолия и поиск смысла',
    msg: 'Что в моей библиотеке передает меланхолию и поиск смысла жизни?',
  },
  {
    label: 'Я уже где-то встречал похожую мысль',
    msg: 'Я уже где-то встречал похожую мысль об Übermensch — напомни и найди параллели.',
  },
  {
    label: 'Обсудить Ницше / Заратустру',
    msg: 'Синтезируй идеи о сверхчеловеке из Заратустры и других книг в библиотеке.',
  },
];

export function buildVoiceBlocks(
  polyphony: PolyphonyTrace | undefined,
  sources: ConversationalSourceDto[] | undefined,
): VoiceBlock[] {
  if (!polyphony?.cross_book || !polyphony.content_item_ids?.length) {
    return [];
  }
  const byId = new Map<string, ConversationalSourceDto>();
  for (const s of sources ?? []) {
    const cid = s.content_item_id;
    if (cid && !byId.has(cid)) {
      byId.set(cid, s);
    }
  }
  return polyphony.content_item_ids.map((cid) => {
    const src = byId.get(cid);
    return {
      content_item_id: cid,
      title: src?.title || cid,
      knowledge_level: src?.knowledge_level,
      locator: src?.locator,
    };
  });
}
