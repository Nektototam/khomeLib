import type { ReactNode } from 'react';

import type { Metadata } from 'next';

import { AppShell } from '@/components/app/app-shell';
import { CommandPalette } from '@/components/app/command-palette';
import { getAppVersionLabel } from '@/lib/app-version';
import { getCurrentSessionUser } from '@/lib/server/session';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Аристотель',
  description: 'Разговор с вашей домашней библиотекой: каталог, чтение и смысловой поиск.',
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
        <AppShell currentUser={currentUser} appVersionLabel={appVersionLabel}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
