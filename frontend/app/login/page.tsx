import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { LoginForm } from '@/components/auth/login-form';
import { Card } from '@/components/ui/card';
import { fetchApi } from '@/lib/api/client';
import { resolvePostAuthDestination } from '@/lib/auth-destination';
import { getCurrentSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

type HealthSsoInfo = {
  sso_enabled?: boolean;
  pasparto_web_url?: string | null;
};

async function fetchSsoInfo(): Promise<HealthSsoInfo> {
  try {
    return await fetchApi<HealthSsoInfo>('/health/live');
  } catch {
    return {};
  }
}

export default async function LoginPage() {
  const currentUser = await getCurrentSessionUser();
  if (currentUser) {
    redirect(resolvePostAuthDestination(null, currentUser.is_admin));
  }

  const ssoInfo = await fetchSsoInfo();

  return (
    <Card asChild className="stack p-6 auth-page-shell">
      <section>
        <span className="kicker">вход</span>
        <h1 className="detail-title">Войти в библиотеку</h1>
        <p className="muted">
          Войдите под своим логином и паролем, чтобы разговаривать с Аристотелем, открыть личное
          чтение и, при необходимости, операторскую консоль.
        </p>
        <Suspense fallback={null}>
          <LoginForm
            ssoEnabled={Boolean(ssoInfo.sso_enabled)}
            paspartoWebUrl={ssoInfo.pasparto_web_url ?? null}
          />
        </Suspense>
      </section>
    </Card>
  );
}
