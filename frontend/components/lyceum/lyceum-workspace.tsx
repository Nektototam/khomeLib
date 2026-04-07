'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { chatAboutContentItem } from '@/lib/api/ai';
import { buildLyceumBookHref, type LyceumContext } from '@/lib/lyceum';
import {
  appendRecentLyceumTrailEntry,
  buildLyceumTrailEntry,
  isLyceumTrailEntrySaved,
  saveLyceumTrailEntry,
  type LyceumTrailEntry,
} from '@/lib/lyceum-trail';
import type { AiChatResponse } from '@/lib/types/ai';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

type LyceumWorkspaceProps = {
  context: LyceumContext;
};

type LyceumSourceSummary = {
  id: string;
  title: string;
  reason: string;
  snippet: string | null;
};

type WorkspaceViewModel = {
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

type LyceumContextFactsProps = {
  context: LyceumContext;
  viewModel: WorkspaceViewModel;
};

type LyceumResponseSectionProps = {
  currentTrailEntry: LyceumTrailEntry | null;
  currentTrailSaved: boolean;
  onSaveCurrentTrail: () => void;
  response: AiChatResponse | null;
  sourceSummary: LyceumSourceSummary[] | null;
};

type LyceumActiveWorkspaceProps = {
  context: LyceumContext;
  currentTrailEntry: LyceumTrailEntry | null;
  currentTrailSaved: boolean;
  errorMessage: string | null;
  isSubmitting: boolean;
  message: string;
  onChangeMessage: (value: string) => void;
  onClearResponse: () => void;
  onSaveCurrentTrail: () => void;
  onSubmit: (event: React.SyntheticEvent<HTMLFormElement>) => void;
  response: AiChatResponse | null;
  sourceSummary: LyceumSourceSummary[] | null;
  viewModel: WorkspaceViewModel;
};

function getDefaultPrompt(context: LyceumContext): string {
  if (context.mode === 'passage') {
    return 'Объясни этот фрагмент простыми словами и покажи, почему он важен в книге.';
  }

  return 'Кратко объясни, о чём эта книга и какой у неё главный тезис.';
}

function buildPassageRequestMessage(context: LyceumContext, question: string): string {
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

function getSourceSummary(response: AiChatResponse | null): LyceumSourceSummary[] | null {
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

function getWorkspaceViewModel(context: LyceumContext): WorkspaceViewModel {
  const hasPassageContext = context.mode === 'passage' && Boolean(context.contentItemId && context.fragment);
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
      summary: 'Ликей удерживает конкретную цитату перед глазами и отвечает в масштабе книги, а не всей библиотеки.',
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
      summary: 'Ликей отвечает по текущей книге и держит разговор в её границах — без прыжка в общий whole-library чат.',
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

function LyceumEntryChooser() {
  return (
    <section className="panel panel-content stack" aria-label="Режимы Ликея">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">workspace</span>
          <h2 className="detail-title">Выберите точку входа</h2>
          <p className="card-summary section-summary-text">
            Ликей уже умеет работать в двух ясных режимах: по книге и по выделенному фрагменту.
            Важно зайти к нему из правильного контекста, а не звать в пустоту.
          </p>
        </div>
      </div>

      <div className="hub-entry-grid">
        <article className="panel hub-entry-card stack">
          <span className="kicker">book mode</span>
          <h3 className="hub-entry-title">Вопрос по книге</h3>
          <p className="card-summary">
            Откройте карточку материала и перейдите в Ликей, чтобы удержать разговор в масштабе одной книги.
          </p>
          <div className="hub-entry-actions">
            <Button asChild variant="secondary">
              <Link href="/catalog">Выбрать книгу</Link>
            </Button>
          </div>
        </article>

        <article className="panel hub-entry-card stack">
          <span className="kicker">passage mode</span>
          <h3 className="hub-entry-title">Разобрать трудный фрагмент</h3>
          <p className="card-summary">
            Откройте reader, выделите место в тексте и отправьте его в Ликей — тогда ответ останется привязанным к цитате.
          </p>
          <div className="hub-entry-actions">
            <Button asChild variant="secondary">
              <Link href="/catalog">Открыть книгу для чтения</Link>
            </Button>
          </div>
        </article>
      </div>
    </section>
  );
}

function LyceumSources({ sourceSummary }: Readonly<{ sourceSummary: LyceumSourceSummary[] | null }>) {
  if (!sourceSummary) {
    return null;
  }

  return (
    <div className="stack compact-gap" aria-label="Источники ответа Ликея">
      <span className="detail-fact-label">Источники</span>
      <div className="grid cards">
        {sourceSummary.map((source) => (
          <article key={source.id} className="panel panel-content stack compact-gap">
            <h3 className="card-title">{source.title}</h3>
            <p className="muted">{source.reason}</p>
            {source.snippet ? <p className="card-summary">{source.snippet}</p> : null}
          </article>
        ))}
      </div>
    </div>
  );
}

function LyceumContextFacts({
  context,
  viewModel,
}: Readonly<LyceumContextFactsProps>) {
  return (
    <>
      <div className="detail-fact-grid">
        <article className="detail-fact-card">
          <span className="detail-fact-label">Материал</span>
          <strong>{context.title ?? 'Текущая книга'}</strong>
        </article>
        <article className="detail-fact-card">
          <span className="detail-fact-label">Режим</span>
          <strong>{viewModel.isPassage ? 'Фрагмент внутри книги' : 'Книга целиком'}</strong>
        </article>
        {context.placeLabel ? (
          <article className="detail-fact-card">
            <span className="detail-fact-label">Точка входа</span>
            <strong>{context.placeHint ? `${context.placeLabel} · ${context.placeHint}` : context.placeLabel}</strong>
          </article>
        ) : null}
      </div>

      {viewModel.isPassage && context.fragment ? (
        <article className="panel panel-content stack compact-gap">
          <span className="detail-fact-label">Выбранный фрагмент</span>
          <blockquote className="card-summary lyceum-quote">«{context.fragment}»</blockquote>
        </article>
      ) : null}
    </>
  );
}

function LyceumResponseSection({
  currentTrailEntry,
  currentTrailSaved,
  onSaveCurrentTrail,
  response,
  sourceSummary,
}: Readonly<LyceumResponseSectionProps>) {
  if (!response) {
    return null;
  }

  return (
    <div className="stack compact-gap">
      <Alert variant="info">
        <AlertTitle>Ответ Ликея</AlertTitle>
        <AlertDescription>
          <p className="whitespace-pre-wrap">{response.content}</p>
        </AlertDescription>
      </Alert>
      {currentTrailEntry ? (
        <div className="detail-actions">
          <Button
            type="button"
            variant="secondary"
            onClick={onSaveCurrentTrail}
            disabled={currentTrailSaved}
          >
            {currentTrailSaved ? 'Сохранено в следе' : 'Сохранить в след'}
          </Button>
        </div>
      ) : null}
      <LyceumSources sourceSummary={sourceSummary} />
    </div>
  );
}

function LyceumActiveWorkspace({
  context,
  currentTrailEntry,
  currentTrailSaved,
  errorMessage,
  isSubmitting,
  message,
  onChangeMessage,
  onClearResponse,
  onSaveCurrentTrail,
  onSubmit,
  response,
  sourceSummary,
  viewModel,
}: Readonly<LyceumActiveWorkspaceProps>) {
  const canSubmit = Boolean(context.contentItemId) && message.trim().length > 0 && !isSubmitting;

  return (
    <section className="panel panel-content stack" aria-label="Активный режим Ликея">
      <div className="section-heading">
        <div className="stack compact-gap section-heading-copy">
          <span className="kicker">{viewModel.topKicker}</span>
          <h2 className="detail-title">{viewModel.title}</h2>
          <p className="card-summary section-summary-text">{viewModel.summary}</p>
        </div>
        <div className="section-heading-meta">
          <span>{viewModel.isPassage ? 'scope: фрагмент' : 'scope: книга'}</span>
          {context.title ? <span>{context.title}</span> : null}
        </div>
      </div>

      <LyceumContextFacts context={context} viewModel={viewModel} />

      <form className="stack compact-gap" onSubmit={onSubmit}>
        <Textarea
          name="lyceum-question"
          value={message}
          onChange={(event) => {
            onChangeMessage(event.currentTarget.value);
          }}
          placeholder={viewModel.textareaPlaceholder}
          aria-label={viewModel.textareaAriaLabel}
        />

        <div className="detail-actions">
          <Button type="submit" disabled={!canSubmit}>
            {isSubmitting ? 'Ликей думает…' : viewModel.submitLabel}
          </Button>

          <Button asChild variant="secondary">
            <Link href={viewModel.sourceHref}>{viewModel.sourceAction}</Link>
          </Button>

          {response ? (
            <Button type="button" variant="secondary" onClick={onClearResponse}>
              Очистить ответ
            </Button>
          ) : null}

          {viewModel.isPassage ? (
            <Button asChild variant="secondary">
              <Link href={viewModel.bookHref}>Перейти к книге целиком</Link>
            </Button>
          ) : null}
        </div>
      </form>

      {errorMessage ? (
        <Alert variant="destructive">
          <AlertTitle>Ликей не ответил</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <LyceumResponseSection
        currentTrailEntry={currentTrailEntry}
        currentTrailSaved={currentTrailSaved}
        onSaveCurrentTrail={onSaveCurrentTrail}
        response={response}
        sourceSummary={sourceSummary}
      />
    </section>
  );
}

export function LyceumWorkspace({ context }: Readonly<LyceumWorkspaceProps>) {
  const [message, setMessage] = useState(() => getDefaultPrompt(context));
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [response, setResponse] = useState<AiChatResponse | null>(null);
  const [lastSubmittedQuestion, setLastSubmittedQuestion] = useState<string | null>(null);
  const [currentTrailEntry, setCurrentTrailEntry] = useState<LyceumTrailEntry | null>(null);
  const [currentTrailSaved, setCurrentTrailSaved] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setMessage(getDefaultPrompt(context));
    setSessionId(null);
    setResponse(null);
    setLastSubmittedQuestion(null);
    setCurrentTrailEntry(null);
    setCurrentTrailSaved(false);
    setErrorMessage(null);
  }, [
    context.contentItemId,
    context.fragment,
    context.mode,
    context.placeHint,
    context.placeLabel,
    context.title,
  ]);

  const viewModel = useMemo(() => getWorkspaceViewModel(context), [context]);
  const sourceSummary = useMemo(() => getSourceSummary(response), [response]);

  useEffect(() => {
    if (!response || !lastSubmittedQuestion) {
      setCurrentTrailEntry(null);
      setCurrentTrailSaved(false);
      return;
    }

    const nextTrailEntry = buildLyceumTrailEntry(context, lastSubmittedQuestion, response);
    appendRecentLyceumTrailEntry(nextTrailEntry);
    setCurrentTrailEntry(nextTrailEntry);
    setCurrentTrailSaved(isLyceumTrailEntrySaved(nextTrailEntry.id));
  }, [
    context,
    lastSubmittedQuestion,
    response,
  ]);

  function handleClearResponse() {
    setResponse(null);
    setErrorMessage(null);
  }

  function handleSaveCurrentTrail() {
    if (!currentTrailEntry) {
      return;
    }

    saveLyceumTrailEntry(currentTrailEntry);
    setCurrentTrailSaved(true);
  }

  async function handleSubmit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedMessage = message.trim();
    if (!context.contentItemId || trimmedMessage.length === 0 || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setLastSubmittedQuestion(trimmedMessage);

    const requestMessage = viewModel.isPassage
      ? buildPassageRequestMessage(context, trimmedMessage)
      : trimmedMessage;

    try {
      const nextResponse = await chatAboutContentItem(context.contentItemId, {
        message: requestMessage,
        session_id: sessionId,
      });

      setSessionId(nextResponse.session_id);
      setResponse(nextResponse);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Не удалось получить ответ Ликея в выбранном режиме.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!viewModel.hasActiveContext) {
    return <LyceumEntryChooser />;
  }

  return (
    <LyceumActiveWorkspace
      context={context}
      currentTrailEntry={currentTrailEntry}
      currentTrailSaved={currentTrailSaved}
      errorMessage={errorMessage}
      isSubmitting={isSubmitting}
      message={message}
      onChangeMessage={setMessage}
      onClearResponse={handleClearResponse}
      onSaveCurrentTrail={handleSaveCurrentTrail}
      onSubmit={handleSubmit}
      response={response}
      sourceSummary={sourceSummary}
      viewModel={viewModel}
    />
  );
}
