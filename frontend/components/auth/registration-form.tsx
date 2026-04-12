'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { registerAccount } from '@/lib/api/auth';
import type { RegisterFormValues } from '@/lib/schemas/auth';
import { registerSchema } from '@/lib/schemas/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function RegistrationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);

    try {
      const response = await registerAccount(values);
      const returnTo = searchParams.get('return_to');
      if (returnTo) {
        router.replace(returnTo);
        router.refresh();
        return;
      }

      router.replace(response.user.is_admin ? '/admin' : '/me');
      router.refresh();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Не удалось создать аккаунт.');
    }
  });

  return (
    <form onSubmit={onSubmit} className="stack auth-form" noValidate>
      <label className="stack compact-gap">
        <span className="detail-fact-label">Логин</span>
        <Input
          {...register('username')}
          autoComplete="username"
          placeholder="например, aristotle"
        />
        {errors.username ? (
          <span className="muted text-red-600">{errors.username.message}</span>
        ) : null}
      </label>

      <label className="stack compact-gap">
        <span className="detail-fact-label">Пароль</span>
        <Input
          {...register('password')}
          type="password"
          autoComplete="new-password"
          placeholder="не менее 8 символов"
        />
        {errors.password ? (
          <span className="muted text-red-600">{errors.password.message}</span>
        ) : null}
      </label>

      {submitError ? <p className="muted text-red-600">{submitError}</p> : null}

      <div className="auth-form-actions">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Создаём аккаунт…' : 'Зарегистрироваться'}
        </Button>
        <Button asChild variant="secondary">
          <Link href="/login">Уже есть аккаунт</Link>
        </Button>
      </div>
    </form>
  );
}
