'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { loginAccount } from '@/lib/api/auth';
import type { LoginFormValues } from '@/lib/schemas/auth';
import { loginSchema } from '@/lib/schemas/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function LoginForm() {
  const router = useRouter();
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
      const returnTo = searchParams.get('return_to');
      if (returnTo) {
        router.replace(returnTo);
        router.refresh();
        return;
      }
      router.replace(response.user.is_admin ? '/admin' : '/me');
      router.refresh();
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
