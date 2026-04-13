'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import {
  navigateAfterAuth,
  resolvePostAuthDestination,
  waitForAuthenticatedSession,
} from '@/components/auth/post-auth-navigation';
import { loginAccount } from '@/lib/api/auth';
import type { LoginFormValues } from '@/lib/schemas/auth';
import { loginSchema } from '@/lib/schemas/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function LoginForm() {
  const searchParams = useSearchParams();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);

    try {
      const response = await loginAccount(values);
      await waitForAuthenticatedSession();
      navigateAfterAuth(
        resolvePostAuthDestination(searchParams.get('return_to'), response.user.is_admin),
      );
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Не удалось выполнить вход.');
    }
  });

  return (
    <form onSubmit={onSubmit} className="stack auth-form" noValidate>
      <label className="stack compact-gap">
        <span className="detail-fact-label">Логин</span>
        <Input {...register('username')} autoComplete="username" placeholder="ваш логин" />
        {errors.username ? (
          <span className="muted text-red-600">{errors.username.message}</span>
        ) : null}
      </label>

      <label className="stack compact-gap">
        <span className="detail-fact-label">Пароль</span>
        <Input
          {...register('password')}
          type="password"
          autoComplete="current-password"
          placeholder="ваш пароль"
        />
        {errors.password ? (
          <span className="muted text-red-600">{errors.password.message}</span>
        ) : null}
      </label>

      {submitError ? <p className="muted text-red-600">{submitError}</p> : null}

      <div className="auth-form-actions">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Входим…' : 'Войти'}
        </Button>
        <Button asChild variant="secondary">
          <Link href="/register">Создать аккаунт</Link>
        </Button>
      </div>
    </form>
  );
}
