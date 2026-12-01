import type { ReactNode } from 'react';

import type { Metadata, Viewport } from 'next';

import { AppInstall } from '@/components/app/app-install';
import { AppShell } from '@/components/app/app-shell';
import { CommandPalette } from '@/components/app/command-palette';
import { getAppVersionLabel } from '@/lib/app-version';
import { getCurrentSessionUser } from '@/lib/server/session';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Аристотель',
  description: 'Разговор с вашей домашней библиотекой: каталог, чтение и смысловой поиск.',
  applicationName: 'Аристотель',
  appleWebApp: {
    capable: true,
    title: 'Аристотель',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#2f6f5e',
  width: 'device-width',
  initialScale: 1,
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
        <AppInstall />
        <CommandPalette isAuthenticated={Boolean(currentUser)} />
        <AppShell currentUser={currentUser} appVersionLabel={appVersionLabel}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
