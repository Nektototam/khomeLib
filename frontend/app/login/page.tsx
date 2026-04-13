import { redirect } from 'next/navigation';

import { LoginForm } from '@/components/auth/login-form';
import { Card } from '@/components/ui/card';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const currentUser = await getCurrentSessionUser();
  if (currentUser) {
    redirect(currentUser.is_admin ? '/admin' : '/me');
  }

  return (
    <Card asChild className="stack p-6 auth-page-shell">
      <section>
        <span className="kicker">auth</span>
        <h1 className="detail-title">Войти в библиотеку</h1>
        <p className="muted">
          Войдите под своим логином и паролем, чтобы открыть персональный контекст чтения и, при
          необходимости, operator surfaces.
        </p>
        <LoginForm />
      </section>
    </Card>
  );
}
