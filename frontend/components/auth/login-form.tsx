'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck } from 'lucide-react';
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
import { buildPaspartoAuthorizeUrl, createSsoState } from '@/lib/sso';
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

export type LoginFormProps = {
  ssoEnabled?: boolean;
  paspartoWebUrl?: string | null;
  onSsoRedirect?: (url: string) => void;
};

function defaultRedirect(url: string): void {
  window.location.assign(url);
}

export function LoginForm({
  ssoEnabled = false,
  paspartoWebUrl = null,
  onSsoRedirect,
}: LoginFormProps = {}) {
  const searchParams = useSearchParams();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const showSsoButton = Boolean(ssoEnabled && paspartoWebUrl);

  const handleSsoLogin = () => {
    if (!paspartoWebUrl) return;
    const state = createSsoState(searchParams.get('return_to'));
    const targetUrl = buildPaspartoAuthorizeUrl(paspartoWebUrl, window.location.origin, state);
    const redirect = onSsoRedirect ?? defaultRedirect;
    redirect(targetUrl);
  };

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
    <div className="stack">
      {showSsoButton ? (
        <div className="stack gap-3">
          <Button
            type="button"
            variant="secondary"
            className="w-full justify-center gap-2"
            onClick={handleSsoLogin}
          >
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
            Войти через Pasparto
          </Button>
          <p className="muted text-center text-xs">или по логину и паролю</p>
        </div>
      ) : null}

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
    </div>
  );
}
