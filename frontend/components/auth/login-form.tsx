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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';

export function LoginForm() {
  const searchParams = useSearchParams();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = form.handleSubmit(async (values) => {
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
    <Form {...form}>
      <form onSubmit={onSubmit} className="stack auth-form" noValidate>
        <FormField
          control={form.control}
          name="username"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Логин</FormLabel>
              <FormControl>
                <Input {...field} autoComplete="username" placeholder="ваш логин" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Пароль</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="password"
                  autoComplete="current-password"
                  placeholder="ваш пароль"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {submitError ? <p className="muted text-[var(--danger)]">{submitError}</p> : null}

        <div className="auth-form-actions">
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Входим…' : 'Войти'}
          </Button>
          <Button asChild variant="secondary">
            <Link href="/register">Создать аккаунт</Link>
          </Button>
        </div>
      </form>
    </Form>
  );
}
