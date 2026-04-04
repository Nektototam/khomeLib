import { redirect } from 'next/navigation';

import { RegistrationForm } from '@/components/auth/registration-form';
import { getCurrentSessionUser } from '@/lib/server/session';

export default async function RegisterPage() {
  const currentUser = await getCurrentSessionUser();
  if (currentUser) {
    redirect(currentUser.is_admin ? '/admin' : '/me');
  }

  return (
    <section className="panel panel-content stack auth-page-shell">
      <span className="kicker">auth</span>
      <h1 className="detail-title">Создать аккаунт</h1>
      <p className="muted">
        Минималистичная регистрация: только логин и пароль. Первый успешно зарегистрированный пользователь автоматически получает admin-права.
      </p>
      <RegistrationForm />
    </section>
  );
}
