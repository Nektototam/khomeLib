import type { AiChatResponse } from '@/lib/types/ai';
import { buildLyceumBookHref, type LyceumContext } from '@/lib/lyceum';

export type LyceumSourceSummary = {
  id: string;
  title: string;
  reason: string;
  snippet: string | null;
};

export type WorkspaceViewModel = {
  hasActiveContext: boolean;
  isPassage: boolean;
  title: string;
  summary: string;
  submitLabel: string;
  textareaAriaLabel: string;
  textareaPlaceholder: string;
  topKicker: string;
  sourceHref: string;
  sourceAction: string;
  bookHref: string;
};

export function getDefaultPrompt(context: LyceumContext): string {
  if (context.mode === 'passage') {
    return 'Объясни этот фрагмент простыми словами и покажи, почему он важен в книге.';
  }

  return 'Кратко объясни, о чём эта книга и какой у неё главный тезис.';
}

export function buildPassageRequestMessage(context: LyceumContext, question: string): string {
  const lines = [
    'Пользователь просит объяснить конкретный фрагмент книги.',
    context.title ? `Книга: ${context.title}` : null,
    context.placeLabel ? `Текущее место: ${context.placeLabel}` : null,
    context.placeHint ? `Контекст места: ${context.placeHint}` : null,
    context.fragment ? `Фрагмент: «${context.fragment}»` : null,
    `Вопрос: ${question}`,
    'Ответь по-русски, сначала коротко объясни фрагмент, затем, если уместно, свяжи его с книгой.',
  ].filter((line): line is string => Boolean(line));

  return lines.join('\n');
}

export function getSourceSummary(response: AiChatResponse | null): LyceumSourceSummary[] | null {
  if (!response || response.sources.length === 0) {
    return null;
  }

  return response.sources.map((source, index) => ({
    id: `${source.content_item_id}:${index}`,
    title: source.title,
    reason: source.reason,
    snippet: source.snippet,
  }));
}

export function getWorkspaceViewModel(context: LyceumContext): WorkspaceViewModel {
  const hasPassageContext =
    context.mode === 'passage' && Boolean(context.contentItemId && context.fragment);
  const hasBookContext = context.mode === 'book' && Boolean(context.contentItemId);
  const bookHref = context.contentItemId
    ? buildLyceumBookHref({ contentItemId: context.contentItemId, title: context.title })
    : '/catalog';

  let sourceHref = '/catalog';
  let sourceAction = 'Открыть каталог';

  if (hasPassageContext && context.contentItemId) {
    sourceHref = `/items/${context.contentItemId}/read`;
    sourceAction = 'Вернуться в reader';
  } else if (hasBookContext && context.contentItemId) {
    sourceHref = `/items/${context.contentItemId}`;
    sourceAction = 'Открыть карточку книги';
  }

  if (hasPassageContext) {
    return {
      hasActiveContext: true,
      isPassage: true,
      title: 'Разбор фрагмента',
      summary:
        'Ликей удерживает конкретную цитату перед глазами и отвечает в масштабе книги, а не всей библиотеки.',
      submitLabel: 'Разобрать фрагмент',
      textareaAriaLabel: 'Вопрос к Ликею о фрагменте',
      textareaPlaceholder: 'Например: объясни, что здесь говорится простыми словами',
      topKicker: 'passage mode',
      sourceHref,
      sourceAction,
      bookHref,
    };
  }

  if (hasBookContext) {
    return {
      hasActiveContext: true,
      isPassage: false,
      title: 'Разговор о книге',
      summary:
        'Ликей отвечает по текущей книге и держит разговор в её границах — без прыжка в общий whole-library чат.',
      submitLabel: 'Спросить о книге',
      textareaAriaLabel: 'Вопрос к Ликею о книге',
      textareaPlaceholder: 'Например: в чём главный тезис этой книги?',
      topKicker: 'book mode',
      sourceHref,
      sourceAction,
      bookHref,
    };
  }

  return {
    hasActiveContext: false,
    isPassage: false,
    title: '',
    summary: '',
    submitLabel: '',
    textareaAriaLabel: '',
    textareaPlaceholder: '',
    topKicker: 'workspace',
    sourceHref,
    sourceAction,
    bookHref,
  };
}
