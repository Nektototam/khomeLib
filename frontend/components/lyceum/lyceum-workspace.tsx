'use client';

import { useEffect, useMemo, useState } from 'react';

import { chatAboutContentItem } from '@/lib/api/ai';
import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { recordLyceumTrailEntry, saveLyceumTrailEntry } from '@/lib/api/personalization';
import type { LyceumContext } from '@/lib/lyceum';
import { buildLyceumTrailRecordInput, notifyLyceumTrailUpdated } from '@/lib/lyceum-trail';
import type { AiChatResponse } from '@/lib/types/ai';
import type { LyceumTrailEntry } from '@/lib/types/personalization';

import { LyceumActiveWorkspace, LyceumEntryChooser } from './lyceum-workspace-panels';
import {
  buildPassageRequestMessage,
  getDefaultPrompt,
  getSourceSummary,
  getWorkspaceViewModel,
} from './lyceum-workspace-model';

type LyceumWorkspaceProps = {
  context: LyceumContext;
  isAuthenticated: boolean;
};

export function LyceumWorkspace({ context, isAuthenticated }: Readonly<LyceumWorkspaceProps>) {
  const [message, setMessage] = useState(() => getDefaultPrompt(context));
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [response, setResponse] = useState<AiChatResponse | null>(null);
  const [lastSubmittedQuestion, setLastSubmittedQuestion] = useState<string | null>(null);
  const [currentTrailEntry, setCurrentTrailEntry] = useState<LyceumTrailEntry | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingTrail, setIsSavingTrail] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [trailErrorMessage, setTrailErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setMessage(getDefaultPrompt(context));
    setSessionId(null);
    setResponse(null);
    setLastSubmittedQuestion(null);
    setCurrentTrailEntry(null);
    setIsSavingTrail(false);
    setErrorMessage(null);
    setTrailErrorMessage(null);
  }, [context]);

  const viewModel = useMemo(() => getWorkspaceViewModel(context), [context]);
  const sourceSummary = useMemo(() => getSourceSummary(response), [response]);

  useEffect(() => {
    if (!response || !lastSubmittedQuestion) {
      setCurrentTrailEntry(null);
      setTrailErrorMessage(null);
      return;
    }

    if (!isAuthenticated) {
      setCurrentTrailEntry(null);
      setTrailErrorMessage(null);
      return;
    }

    let cancelled = false;
    setTrailErrorMessage(null);

    recordLyceumTrailEntry(buildLyceumTrailRecordInput(context, lastSubmittedQuestion, response))
      .then((entry) => {
        if (cancelled) {
          return;
        }

        setCurrentTrailEntry(entry);
        notifyLyceumTrailUpdated();
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }

        if (error instanceof AuthRequiredError) {
          redirectToLogin(error.returnTo);
          return;
        }

        setCurrentTrailEntry(null);
        setTrailErrorMessage(
          error instanceof Error
            ? error.message
            : 'Не удалось записать интеллектуальный след в персональное хранилище.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [context, isAuthenticated, lastSubmittedQuestion, response]);

  function handleClearResponse() {
    setResponse(null);
    setErrorMessage(null);
    setTrailErrorMessage(null);
  }

  async function handleSaveCurrentTrail() {
    if (!currentTrailEntry || isSavingTrail) {
      return;
    }

    setIsSavingTrail(true);
    setTrailErrorMessage(null);

    try {
      const savedEntry = await saveLyceumTrailEntry(currentTrailEntry.id);
      setCurrentTrailEntry(savedEntry);
      notifyLyceumTrailUpdated();
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        redirectToLogin(error.returnTo);
        return;
      }

      setTrailErrorMessage(
        error instanceof Error
          ? error.message
          : 'Не удалось отметить интеллектуальный след как сохранённый.',
      );
    } finally {
      setIsSavingTrail(false);
    }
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
      isAuthenticated={isAuthenticated}
      currentTrailEntry={currentTrailEntry}
      errorMessage={errorMessage}
      isSubmitting={isSubmitting}
      isSavingTrail={isSavingTrail}
      message={message}
      onChangeMessage={setMessage}
      onClearResponse={handleClearResponse}
      onSaveCurrentTrail={handleSaveCurrentTrail}
      onSubmit={handleSubmit}
      response={response}
      sourceSummary={sourceSummary}
      trailErrorMessage={trailErrorMessage}
      viewModel={viewModel}
    />
  );
}
