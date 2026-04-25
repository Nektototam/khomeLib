'use client';

import { useCallback, useState, useTransition } from 'react';

import { deletePersonalCopy } from '@/lib/api/personalization';
import type { ReaderDescriptor } from '@/lib/types/reader';

type UseReaderPersonalCopyActionsParams = {
  descriptor: ReaderDescriptor;
  refresh: () => void;
};

export function useReaderPersonalCopyActions({
  descriptor,
  refresh,
}: Readonly<UseReaderPersonalCopyActionsParams>) {
  const [isDeleting, startDeleteTransition] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [copyRemoved, setCopyRemoved] = useState(false);

  const handleDeleteCopy = useCallback(() => {
    setDeleteError(null);
    startDeleteTransition(async () => {
      try {
        await deletePersonalCopy(descriptor.content_item_id);
        setCopyRemoved(true);
        refresh();
      } catch (error) {
        setDeleteError(error instanceof Error ? error.message : 'Не удалось удалить личную копию.');
      }
    });
  }, [descriptor.content_item_id, refresh, startDeleteTransition]);

  return {
    deleteError,
    handleDeleteCopy,
    isDeleting,
    personalCopy: copyRemoved ? null : descriptor.personal_copy,
  };
}
