import type { ReactNode } from 'react';

import type { Metadata } from 'next';
import Link from 'next/link';

import { AppNav } from '@/components/app/app-nav';
import { Card } from '@/components/ui/card';
import { getAppVersionLabel } from '@/lib/app-version';
import { getCurrentSessionUser } from '@/lib/server/session';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Аристотель',
  description: 'Локальная библиотека с каталогом, reader и смысловым поиском.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const appVersionLabel = getAppVersionLabel();
  const currentUser = await (async () => {
    try {
      return await getCurrentSessionUser();
    } catch {
      return null;
    }
  })();

  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <div className="app-shell">
          <Card asChild className="app-topbar">
            <header>
              <Link
                href="/"
                className="app-brand"
                aria-label="Перейти на главную страницу Аристотеля"
              >
                <span className="app-brand-mark">Аристотель</span>
                <span className="app-brand-copy">
                  <span className="eyebrow">local-first library</span>
                  <span className="app-brand-subtitle">
                    Каталог, чтение и semantic-поиск поверх домашней библиотеки
                  </span>
                  <span className="app-brand-meta">
                    <span
                      className="app-version-badge"
                      aria-label={`Текущая версия приложения ${appVersionLabel}`}
                      title={`Текущая версия приложения ${appVersionLabel}`}
                    >
                      {appVersionLabel}
                    </span>
                  </span>
                </span>
              </Link>
              <div className="app-topbar-actions">
                <AppNav currentUser={currentUser} />
              </div>
            </header>
          </Card>
          <main className="app-main">{children}</main>
        </div>
      </body>
    </html>
  );
}
