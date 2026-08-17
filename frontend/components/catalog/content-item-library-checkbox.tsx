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
  variant?: 'card' | 'inline';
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
  variant = 'card',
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

  const note =
    !isAuthenticated
      ? 'Нужен вход в аккаунт.'
      : isSubmitting
        ? 'Сохраняем изменение…'
        : errorMessage;

  const toggle = (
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
  );

  if (variant === 'inline') {
    return (
      <div className="detail-library-inline">
        {toggle}
        {note ? <p className="detail-fact-note">{note}</p> : null}
      </div>
    );
  }

  return (
    <article className="detail-fact-card">
      <span className="detail-fact-label">Моя библиотека</span>
      {toggle}
      <p className="detail-fact-note">
        {note ?? 'Поиск по содержимому работает только для книг из вашей библиотеки.'}
      </p>
    </article>
  );
}
