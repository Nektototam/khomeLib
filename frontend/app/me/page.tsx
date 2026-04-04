import Link from 'next/link';

import { LogoutButton } from '@/components/auth/logout-button';
import { PersonalContextView } from '@/components/app/personal-context';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { ApiError } from '@/lib/api/client';
import { getPersonalContext } from '@/lib/server/personalization';
import { requireAuthenticatedUser } from '@/lib/server/session';

export default async function MePage() {
  await requireAuthenticatedUser('/me');

  try {
    const context = await getPersonalContext();

    return (
      <div className="stack">
        <section className="panel panel-content stack">
          <span className="kicker">personal library</span>
          <h1 className="detail-title">Здравствуйте, {context.user.username}</h1>
          <p className="muted">
            Здесь живут ваши continue-reading точки, недавняя активность и личный читательский контекст без смешения с другими пользователями.
          </p>
          <div className="admin-actions-group">
            <Button asChild variant="secondary">
              <Link href="/catalog">Каталог</Link>
            </Button>
            {context.admin_capabilities?.can_access_admin ? (
              <Button asChild variant="secondary">
                <Link href="/admin">Операторская консоль</Link>
              </Button>
            ) : null}
            <LogoutButton redirectTo="/" />
          </div>
        </section>
        <PersonalContextView context={context} />
      </div>
    );
  } catch (error) {
    const message = error instanceof ApiError
      ? error.message
      : 'Не удалось загрузить персональный контекст.';

    return <ErrorState title="Личный контекст недоступен" description={message} />;
  }
}
