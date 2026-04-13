import { redirect } from 'next/navigation';

import { RegistrationForm } from '@/components/auth/registration-form';
import { Card } from '@/components/ui/card';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export default async function RegisterPage() {
  const currentUser = await getCurrentSessionUser();
  if (currentUser) {
    redirect(currentUser.is_admin ? '/admin' : '/me');
  }

  return (
    <Card asChild className="stack p-6 auth-page-shell">
      <section>
        <span className="kicker">auth</span>
        <h1 className="detail-title">Создать аккаунт</h1>
        <p className="muted">
          Минималистичная регистрация: только логин и пароль. Первый успешно зарегистрированный
          пользователь автоматически получает admin-права.
        </p>
        <RegistrationForm />
      </section>
    </Card>
  );
}
