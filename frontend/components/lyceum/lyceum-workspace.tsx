'use client';

import type { LyceumContext } from '@/lib/lyceum';

import { LyceumActiveWorkspace, LyceumEntryChooser } from './lyceum-workspace-panels';
import { useLyceumWorkspaceState } from './lyceum-workspace-state';

type LyceumWorkspaceProps = {
  context: LyceumContext;
  isAuthenticated: boolean;
};

export function LyceumWorkspace({ context, isAuthenticated }: Readonly<LyceumWorkspaceProps>) {
  const {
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
    trailErrorMessage,
    viewModel,
  } = useLyceumWorkspaceState({
    context,
    isAuthenticated,
  });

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
