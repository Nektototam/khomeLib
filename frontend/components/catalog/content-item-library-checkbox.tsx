'use client';

import { useState } from 'react';

import { addPersonalCopy, deletePersonalCopy } from '@/lib/api/personalization';
import { AuthRequiredError, redirectToLogin } from '@/lib/api/client';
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleChange(nextChecked: boolean) {
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      if (nextChecked) {
        await addPersonalCopy(contentItemId);
        setIsInLibrary(true);
        return;
      }

      await deletePersonalCopy(contentItemId);
      setIsInLibrary(false);
    } catch (error) {
      if (error instanceof AuthRequiredError) {
        redirectToLogin(error.returnTo);
        return;
      }

      setErrorMessage(
        error instanceof Error
          ? error.message
          : nextChecked
            ? 'Не удалось добавить в личную библиотеку.'
            : 'Не удалось убрать из личной библиотеки.',
      );
    } finally {
      setIsSubmitting(false);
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
