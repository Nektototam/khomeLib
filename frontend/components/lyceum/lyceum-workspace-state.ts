'use client';

import type { SyntheticEvent } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { chatAboutContentItem } from '@/lib/api/ai';
import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
import { recordLyceumTrailEntry, saveLyceumTrailEntry } from '@/lib/api/personalization';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import type { LyceumContext } from '@/lib/lyceum';
import { buildLyceumTrailRecordInput, notifyLyceumTrailUpdated } from '@/lib/lyceum-trail';
import type { AiChatResponse } from '@/lib/types/ai';
import type { LyceumTrailEntry } from '@/lib/types/personalization';

import {
  buildPassageRequestMessage,
  getDefaultPrompt,
  getSourceSummary,
  getWorkspaceViewModel,
} from './lyceum-workspace-model';

type UseLyceumWorkspaceStateParams = {
  context: LyceumContext;
  isAuthenticated: boolean;
};

export function useLyceumWorkspaceState({
  context,
  isAuthenticated,
}: Readonly<UseLyceumWorkspaceStateParams>) {
  const [message, setMessage] = useState(() => getDefaultPrompt(context));
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [response, setResponse] = useState<AiChatResponse | null>(null);
  const [lastSubmittedQuestion, setLastSubmittedQuestion] = useState<string | null>(null);
  const [currentTrailEntry, setCurrentTrailEntry] = useState<LyceumTrailEntry | null>(null);
  const [trailRecordErrorMessage, setTrailRecordErrorMessage] = useState<string | null>(null);

  const viewModel = useMemo(() => getWorkspaceViewModel(context), [context]);
  const sourceSummary = useMemo(() => getSourceSummary(response), [response]);

  const {
    clearError: clearSubmitError,
    errorMessage,
    isSubmitting,
    run: runSubmit,
  } = useAsyncAction({
    getErrorMessage: (error) =>
      error instanceof Error
        ? error.message
        : 'Не удалось получить ответ Ликея в выбранном режиме.',
  });
  const {
    clearError: clearSaveTrailError,
    errorMessage: saveTrailErrorMessage,
    isSubmitting: isSavingTrail,
    run: runSaveTrail,
  } = useAsyncAction({
    getErrorMessage: (error) =>
      error instanceof Error
        ? error.message
        : 'Не удалось отметить интеллектуальный след как сохранённый.',
    onAuthRequired: (error) => {
      redirectToLogin(error.returnTo);
    },
  });

  useEffect(() => {
    setMessage(getDefaultPrompt(context));
    setSessionId(null);
    setResponse(null);
    setLastSubmittedQuestion(null);
    setCurrentTrailEntry(null);
    setTrailRecordErrorMessage(null);
    clearSubmitError();
    clearSaveTrailError();
  }, [clearSaveTrailError, clearSubmitError, context]);

  useEffect(() => {
    if (!response || !lastSubmittedQuestion) {
      setCurrentTrailEntry(null);
      setTrailRecordErrorMessage(null);
      clearSaveTrailError();
      return;
    }

    if (!isAuthenticated) {
      setCurrentTrailEntry(null);
      setTrailRecordErrorMessage(null);
      clearSaveTrailError();
      return;
    }

    let cancelled = false;
    setTrailRecordErrorMessage(null);
    clearSaveTrailError();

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
        setTrailRecordErrorMessage(
          error instanceof Error
            ? error.message
            : 'Не удалось записать интеллектуальный след в персональное хранилище.',
        );
      });

    return () => {
      cancelled = true;
    };
  }, [
    clearSaveTrailError,
    context,
    isAuthenticated,
    lastSubmittedQuestion,
    response,
  ]);

  const handleClearResponse = useCallback(() => {
    setResponse(null);
    setLastSubmittedQuestion(null);
    setTrailRecordErrorMessage(null);
    clearSubmitError();
    clearSaveTrailError();
  }, [clearSaveTrailError, clearSubmitError]);

  const handleSaveCurrentTrail = useCallback(async () => {
    if (!currentTrailEntry) {
      return;
    }

    setTrailRecordErrorMessage(null);

    await runSaveTrail(() => saveLyceumTrailEntry(currentTrailEntry.id), {
      onSuccess: (savedEntry) => {
        setCurrentTrailEntry(savedEntry);
        notifyLyceumTrailUpdated();
      },
    });
  }, [currentTrailEntry, runSaveTrail]);

  const handleSubmit = useCallback(
    async (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();

      const trimmedMessage = message.trim();
      if (!context.contentItemId || trimmedMessage.length === 0) {
        return;
      }

      setTrailRecordErrorMessage(null);
      clearSaveTrailError();

      const requestMessage = viewModel.isPassage
        ? buildPassageRequestMessage(context, trimmedMessage)
        : trimmedMessage;

      await runSubmit(
        () =>
          chatAboutContentItem(context.contentItemId!, {
            message: requestMessage,
            session_id: sessionId,
          }),
        {
          onSuccess: (nextResponse) => {
            setSessionId(nextResponse.session_id);
            setResponse(nextResponse);
            setLastSubmittedQuestion(trimmedMessage);
          },
        },
      );
    },
    [clearSaveTrailError, context, message, runSubmit, sessionId, viewModel.isPassage],
  );

  return {
    currentTrailEntry,
    errorMessage,
    handleClearResponse,
    handleSaveCurrentTrail,
    handleSubmit,
    isSavingTrail,
    isSubmitting,
    message,
    response,
    setMessage,
    sourceSummary,
    trailErrorMessage: trailRecordErrorMessage ?? saveTrailErrorMessage,
    viewModel,
  };
}