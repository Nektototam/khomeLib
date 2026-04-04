import { redirect } from 'next/navigation';

import { LoginForm } from '@/components/auth/login-form';
import { getCurrentSessionUser } from '@/lib/server/session';

export default async function LoginPage() {
  const currentUser = await getCurrentSessionUser();
  if (currentUser) {
    redirect(currentUser.is_admin ? '/admin' : '/me');
  }

  return (
    <section className="panel panel-content stack auth-page-shell">
      <span className="kicker">auth</span>
      <h1 className="detail-title">Войти в библиотеку</h1>
      <p className="muted">
        Войдите под своим логином и паролем, чтобы открыть персональный контекст чтения и, при необходимости, operator surfaces.
      </p>
      <LoginForm />
    </section>
  );
}
