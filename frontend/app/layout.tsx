import type { ReactNode } from 'react';

import type { Metadata } from 'next';
import Link from 'next/link';

import { AppNav } from '@/components/app/app-nav';
import { CommandPalette } from '@/components/app/command-palette';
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
        <CommandPalette isAuthenticated={Boolean(currentUser)} />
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
          <Card asChild className="app-footer">
            <footer aria-label="Подвал приложения">
              <div className="app-footer-grid">
                <div className="app-footer-copy">
                  <span className="eyebrow">library workspace</span>
                  <strong className="app-footer-title">Аристотель</strong>
                  <p className="app-footer-summary">
                    Локальная библиотека для чтения, каталога и semantic-поиска.
                  </p>
                </div>

                <nav className="app-footer-nav" aria-label="Навигация в подвале">
                  <Link href="/">Чат</Link>
                  <Link href="/catalog">Каталог</Link>
                  <Link href="/lyceum">Ликей</Link>
                  <Link href="/home">Обзор</Link>
                  {currentUser ? <Link href="/me/search">Личный поиск</Link> : null}
                </nav>

                <div className="app-footer-meta">
                  <span className="app-version-badge">{appVersionLabel}</span>
                  <p>
                    Reader, каталог и личные артефакты остаются внутри вашей локальной рабочей
                    области — footer отмечает границу страницы и даёт быстрый путь назад в основные
                    режимы.
                  </p>
                </div>
              </div>
            </footer>
          </Card>
        </div>
      </body>
    </html>
  );
}
