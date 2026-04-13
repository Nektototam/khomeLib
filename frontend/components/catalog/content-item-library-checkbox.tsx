'use client';

import { useState } from 'react';

import { addPersonalCopy, deletePersonalCopy } from '@/lib/api/personalization';
import { redirectToLogin } from '@/lib/api/client';
import { useAsyncAction } from '@/lib/hooks/use-async-action';
import type { PersonalCopy } from '@/lib/types/personalization';

type ContentItemLibraryCheckboxProps = {
  contentItemId: string;
  personalCopy: PersonalCopy | null;
  isAuthenticated: boolean;
};

function isCopyPresent(personalCopy: PersonalCopy | null): boolean {
  if (!personalCopy) {
    return false;
  }

  return (
    personalCopy.availability_status === 'ready' || personalCopy.availability_status === 'stale'
  );
}

export function ContentItemLibraryCheckbox({
  contentItemId,
  personalCopy,
  isAuthenticated,
}: ContentItemLibraryCheckboxProps) {
  const [isInLibrary, setIsInLibrary] = useState(isCopyPresent(personalCopy));
  const { errorMessage, isSubmitting, run } = useAsyncAction({
    onAuthRequired: (error) => {
      redirectToLogin(error.returnTo);
    },
  });

  async function handleChange(nextChecked: boolean) {
    const result = nextChecked
      ? await run(
          async () => {
            await addPersonalCopy(contentItemId);
          },
          {
            getErrorMessage: (error) =>
              error instanceof Error ? error.message : 'Не удалось добавить в личную библиотеку.',
          },
        )
      : await run(
          async () => {
            await deletePersonalCopy(contentItemId);
          },
          {
            getErrorMessage: (error) =>
              error instanceof Error
                ? error.message
                : 'Не удалось убрать из личной библиотеки.',
          },
        );

    if (result.status === 'success') {
      if (nextChecked) {
        setIsInLibrary(true);
        return;
      }

      setIsInLibrary(false);
    }
  }

  return (
    <article className="detail-fact-card">
      <span className="detail-fact-label">Моя библиотека</span>
      <label className="detail-library-toggle">
        <input
          aria-label="В личной библиотеке"
          className="detail-library-toggle-input"
          type="checkbox"
          checked={isInLibrary}
          disabled={!isAuthenticated || isSubmitting}
          onChange={(event) => {
            void handleChange(event.currentTarget.checked);
          }}
        />
        <span>В личной библиотеке</span>
      </label>
      <p className="detail-fact-note">
        {!isAuthenticated
          ? 'Нужен вход в аккаунт.'
          : isSubmitting
            ? 'Сохраняем изменение…'
            : (errorMessage ??
              'Поиск по содержимому работает только для книг из вашей библиотеки.')}
      </p>
    </article>
  );
}
