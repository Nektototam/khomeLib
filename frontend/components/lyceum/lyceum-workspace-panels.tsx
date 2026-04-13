'use client';

import Link from 'next/link';
import type { SyntheticEvent } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EntryCard, PageSection, SectionHeader } from '@/components/ui/page-shell';
import { Textarea } from '@/components/ui/textarea';
import { buildLoginHref } from '@/lib/api/client';
import type { AiChatResponse } from '@/lib/types/ai';
import type { LyceumTrailEntry } from '@/lib/types/personalization';
import type { LyceumContext } from '@/lib/lyceum';

import type { LyceumSourceSummary, WorkspaceViewModel } from './lyceum-workspace-model';

type LyceumContextFactsProps = {
  context: LyceumContext;
  viewModel: WorkspaceViewModel;
};

type LyceumResponseSectionProps = {
  isAuthenticated: boolean;
  currentTrailEntry: LyceumTrailEntry | null;
  isSavingTrail: boolean;
  onSaveCurrentTrail: () => void;
  response: AiChatResponse | null;
  sourceSummary: LyceumSourceSummary[] | null;
  trailErrorMessage: string | null;
};

type LyceumActiveWorkspaceProps = {
  context: LyceumContext;
  isAuthenticated: boolean;
  currentTrailEntry: LyceumTrailEntry | null;
  errorMessage: string | null;
  isSubmitting: boolean;
  isSavingTrail: boolean;
  message: string;
  onChangeMessage: (value: string) => void;
  onClearResponse: () => void;
  onSaveCurrentTrail: () => void;
  onSubmit: (event: SyntheticEvent<HTMLFormElement>) => void;
  response: AiChatResponse | null;
  sourceSummary: LyceumSourceSummary[] | null;
  trailErrorMessage: string | null;
  viewModel: WorkspaceViewModel;
};

export function LyceumEntryChooser() {
  return (
    <PageSection aria-label="Режимы Ликея">
      <SectionHeader
        kicker="workspace"
        title="Выберите точку входа"
        summary="Ликей уже умеет работать в двух ясных режимах: по книге и по выделенному фрагменту. Важно зайти к нему из правильного контекста, а не звать в пустоту."
      />

      <div className="hub-entry-grid">
        <EntryCard
          kicker="book mode"
          title="Вопрос по книге"
          summary="Откройте карточку материала и перейдите в Ликей, чтобы удержать разговор в масштабе одной книги."
          actions={
            <Button asChild variant="secondary">
              <Link href="/catalog">Выбрать книгу</Link>
            </Button>
          }
        />

        <EntryCard
          kicker="passage mode"
          title="Разобрать трудный фрагмент"
          summary="Откройте reader, выделите место в тексте и отправьте его в Ликей — тогда ответ останется привязанным к цитате."
          actions={
            <Button asChild variant="secondary">
              <Link href="/catalog">Открыть книгу для чтения</Link>
            </Button>
          }
        />
      </div>
    </PageSection>
  );
}

function LyceumSources({
  sourceSummary,
}: Readonly<{ sourceSummary: LyceumSourceSummary[] | null }>) {
  if (!sourceSummary) {
    return null;
  }

  return (
    <div className="stack compact-gap" aria-label="Источники ответа Ликея">
      <span className="detail-fact-label">Источники</span>
      <div className="grid cards">
        {sourceSummary.map((source) => (
          <Card asChild key={source.id} className="stack compact-gap p-6">
            <article>
              <h3 className="card-title">{source.title}</h3>
              <p className="muted">{source.reason}</p>
              {source.snippet ? <p className="card-summary">{source.snippet}</p> : null}
            </article>
          </Card>
        ))}
      </div>
    </div>
  );
}

function LyceumContextFacts({ context, viewModel }: Readonly<LyceumContextFactsProps>) {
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
            <strong>
              {context.placeHint
                ? `${context.placeLabel} · ${context.placeHint}`
                : context.placeLabel}
            </strong>
          </article>
        ) : null}
      </div>

      {viewModel.isPassage && context.fragment ? (
        <Card asChild className="stack compact-gap p-6">
          <article>
            <span className="detail-fact-label">Выбранный фрагмент</span>
            <blockquote className="card-summary lyceum-quote">«{context.fragment}»</blockquote>
          </article>
        </Card>
      ) : null}
    </>
  );
}

function LyceumResponseSection({
  isAuthenticated,
  currentTrailEntry,
  isSavingTrail,
  onSaveCurrentTrail,
  response,
  sourceSummary,
  trailErrorMessage,
}: Readonly<LyceumResponseSectionProps>) {
  if (!response) {
    return null;
  }

  const isSaved = Boolean(currentTrailEntry?.saved_at);
  let saveButtonLabel = 'Сохранить в след';
  if (isSaved) {
    saveButtonLabel = 'Сохранено в следе';
  } else if (isSavingTrail) {
    saveButtonLabel = 'Сохраняем след…';
  }
  const showLoginPrompt = isAuthenticated === false;

  return (
    <div className="stack compact-gap">
      <Alert variant="info">
        <AlertTitle>Ответ Ликея</AlertTitle>
        <AlertDescription>
          <p className="whitespace-pre-wrap">{response.content}</p>
        </AlertDescription>
      </Alert>

      {trailErrorMessage ? (
        <Alert variant="destructive">
          <AlertTitle>След не сохранился</AlertTitle>
          <AlertDescription>{trailErrorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {isAuthenticated && currentTrailEntry ? (
        <div className="detail-actions">
          <Button
            type="button"
            variant="secondary"
            onClick={onSaveCurrentTrail}
            disabled={isSaved || isSavingTrail}
          >
            {saveButtonLabel}
          </Button>
        </div>
      ) : null}

      {showLoginPrompt ? (
        <div className="detail-actions">
          <span className="muted">
            Чтобы ответы Ликея сохранялись в БД и возвращались в интеллектуальный след, нужна
            авторизация.
          </span>
          <Button asChild variant="secondary">
            <Link href={buildLoginHref('/lyceum')}>Войти и включить след</Link>
          </Button>
        </div>
      ) : null}

      <LyceumSources sourceSummary={sourceSummary} />
    </div>
  );
}

export function LyceumActiveWorkspace({
  context,
  isAuthenticated,
  currentTrailEntry,
  errorMessage,
  isSubmitting,
  isSavingTrail,
  message,
  onChangeMessage,
  onClearResponse,
  onSaveCurrentTrail,
  onSubmit,
  response,
  sourceSummary,
  trailErrorMessage,
  viewModel,
}: Readonly<LyceumActiveWorkspaceProps>) {
  const canSubmit = Boolean(context.contentItemId) && message.trim().length > 0 && !isSubmitting;

  return (
    <PageSection aria-label="Активный режим Ликея">
      <SectionHeader
        kicker={viewModel.topKicker}
        title={viewModel.title}
        summary={viewModel.summary}
        meta={
          <>
            <span>{viewModel.isPassage ? 'scope: фрагмент' : 'scope: книга'}</span>
            {context.title ? <span>{context.title}</span> : null}
          </>
        }
      />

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
        isAuthenticated={isAuthenticated}
        currentTrailEntry={currentTrailEntry}
        isSavingTrail={isSavingTrail}
        onSaveCurrentTrail={onSaveCurrentTrail}
        response={response}
        sourceSummary={sourceSummary}
        trailErrorMessage={trailErrorMessage}
      />
    </PageSection>
  );
}
