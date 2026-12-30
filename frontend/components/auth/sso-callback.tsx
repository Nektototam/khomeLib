'use client';

import { Loader2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  navigateAfterAuth,
  resolvePostAuthDestination,
  waitForAuthenticatedSession,
} from '@/components/auth/post-auth-navigation';
import { Button } from '@/components/ui/button';
import { exchangeSsoCode } from '@/lib/api/auth';
import {
  buildPaspartoAuthorizeUrl,
  clearSsoState,
  consumeSsoReturnTo,
  consumeSsoState,
  createSsoState,
} from '@/lib/sso';

export type SsoCallbackProps = {
  paspartoWebUrl?: string | null;
  onSsoRedirect?: (url: string) => void;
};

function defaultRedirect(url: string): void {
  window.location.assign(url);
}

export function SsoCallback({ paspartoWebUrl = null, onSsoRedirect }: SsoCallbackProps = {}) {
  const searchParams = useSearchParams();
  const code = searchParams.get('code')?.trim() ?? '';
  const state = searchParams.get('state')?.trim() || null;

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const attemptKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const attemptKey = `${code}:${state ?? ''}`;
    // Guard against React StrictMode running the mount effect twice and double-consuming the single-use code.
    if (attemptKeyRef.current === attemptKey) {
      return;
    }
    attemptKeyRef.current = attemptKey;

    if (!code) {
      clearSsoState();
      setErrorMessage('Код авторизации Pasparto не передан. Попробуйте войти снова.');
      return;
    }

    let returnTo: string | null = null;
    if (state !== null) {
      const expectedState = consumeSsoState();
      returnTo = consumeSsoReturnTo();
      if (!expectedState || expectedState !== state) {
        setErrorMessage('Не удалось подтвердить состояние запроса (CSRF). Попробуйте войти снова.');
        return;
      }
    } else {
      // IdP-initiated launch from Pasparto EcosystemSwitcher omits state.
      clearSsoState();
    }

    void (async () => {
      try {
        const response = await exchangeSsoCode(code);
        await waitForAuthenticatedSession();
        navigateAfterAuth(resolvePostAuthDestination(returnTo, response.user.is_admin));
      } catch (error) {
        setErrorMessage(
          error instanceof Error
            ? error.message
            : 'Не удалось завершить вход через Pasparto. Войдите по логину и паролю.',
        );
      }
    })();
  }, [code, state]);

  const handleRetrySso = () => {
    if (!paspartoWebUrl) return;
    const nextState = createSsoState(null);
    const targetUrl = buildPaspartoAuthorizeUrl(paspartoWebUrl, window.location.origin, nextState);
    const redirect = onSsoRedirect ?? defaultRedirect;
    redirect(targetUrl);
  };

  if (errorMessage) {
    return (
      <div className="stack gap-4">
        <p role="alert" className="muted text-[var(--danger)]">
          {errorMessage}
        </p>
        <div className="auth-form-actions">
          {paspartoWebUrl ? (
            <Button type="button" onClick={handleRetrySso} className="gap-2">
              <ShieldCheck className="h-4 w-4" aria-hidden />
              Повторить через Pasparto
            </Button>
          ) : null}
          <Button asChild variant="secondary">
            <Link href="/login">Войти по логину и паролю</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-4 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden />
      <p className="muted">Проверяем код авторизации Pasparto…</p>
    </div>
  );
}
