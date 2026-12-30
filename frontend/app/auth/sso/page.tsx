import { Suspense } from 'react';

import { SsoCallback } from '@/components/auth/sso-callback';
import { Card } from '@/components/ui/card';
import { fetchApi } from '@/lib/api/client';

export const dynamic = 'force-dynamic';

type HealthSsoInfo = {
  pasparto_web_url?: string | null;
};

async function fetchPaspartoWebUrl(): Promise<string | null> {
  try {
    const data = await fetchApi<HealthSsoInfo>('/health/live');
    return data.pasparto_web_url ?? null;
  } catch {
    return null;
  }
}

export default async function SsoCallbackPage() {
  const paspartoWebUrl = await fetchPaspartoWebUrl();

  return (
    <Card asChild className="stack p-6 auth-page-shell">
      <section>
        <span className="kicker">вход · sso</span>
        <h1 className="detail-title">Вход через Pasparto</h1>
        <p className="muted">Подтверждаем одноразовый код и открываем вашу библиотеку.</p>
        <Suspense fallback={null}>
          <SsoCallback paspartoWebUrl={paspartoWebUrl} />
        </Suspense>
      </section>
    </Card>
  );
}
