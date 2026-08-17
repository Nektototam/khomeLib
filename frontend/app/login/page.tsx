import { redirect } from 'next/navigation';

import { LoginForm } from '@/components/auth/login-form';
import { Card } from '@/components/ui/card';
import { resolvePostAuthDestination } from '@/lib/auth-destination';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const currentUser = await getCurrentSessionUser();
  if (currentUser) {
    redirect(resolvePostAuthDestination(null, currentUser.is_admin));
  }

  return (
    <Card asChild className="stack p-6 auth-page-shell">
      <section>
        <span className="kicker">вход</span>
        <h1 className="detail-title">Войти в библиотеку</h1>
        <p className="muted">
          Войдите под своим логином и паролем, чтобы разговаривать с Аристотелем, открыть личное
          чтение и, при необходимости, операторскую консоль.
        </p>
        <LoginForm />
      </section>
    </Card>
  );
}
