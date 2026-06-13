import Link from 'next/link';

import { LogoutButton } from '@/components/auth/logout-button';
import { PersonalContextView } from '@/components/app/personal-context';
import { SavedLibrary } from '@/components/app/saved-library';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import {
  getPersonalContext,
  getSavedNotes,
  getSavedSelection,
} from '@/lib/server/personalization';
import { requireAuthenticatedUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export default async function MePage() {
  await requireAuthenticatedUser('/me');

  try {
    const [context, selectionResult, notesResult] = await Promise.all([
      getPersonalContext(),
      getSavedSelection().catch(() => null),
      getSavedNotes().catch(() => null),
    ]);

    return (
      <div className="stack">
        <Card asChild className="stack p-6">
          <section>
            <span className="kicker">personal library</span>
            <h1 className="detail-title">Здравствуйте, {context.user.username}</h1>
            <p className="muted">
              Здесь живут ваши continue-reading точки, недавняя активность, личные копии и отдельный
              полнотекстовый поиск без смешения с другими пользователями.
            </p>
            <div className="admin-actions-group">
              <Button asChild variant="secondary">
                <Link href="/catalog">Каталог</Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="/me/search">Личный поиск</Link>
              </Button>
              {context.admin_capabilities?.can_access_admin ? (
                <Button asChild variant="secondary">
                  <Link href="/admin">Операторская консоль</Link>
                </Button>
              ) : null}
              <LogoutButton redirectTo="/" />
            </div>
          </section>
        </Card>
        <PersonalContextView context={context} />
        <SavedLibrary
          initialSelection={selectionResult?.items ?? []}
          initialNotes={notesResult?.items ?? []}
        />
      </div>
    );
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Не удалось загрузить персональный контекст.';

    return <ErrorState title="Личный контекст недоступен" description={message} />;
  }
}
