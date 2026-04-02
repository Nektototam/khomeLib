import type { ReactNode } from 'react';

import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'khomeLib Catalog',
  description: 'Local-first catalog for books and documents in khomeLib.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="ru">
      <body>
        <div className="app-shell">
          <header className="app-header">
            <div className="stack compact-gap">
              <p className="eyebrow">local-first library</p>
              <h1>khomeLib</h1>
              <nav className="app-nav" aria-label="Основная навигация">
                <Link href="/" className="link-button secondary">
                  Каталог
                </Link>
                <Link href="/admin/storage-roots" className="link-button secondary">
                  Оператор
                </Link>
              </nav>
            </div>
            <p className="app-subtitle">
              Каталог материалов, найденных ingest-пайплайном.
            </p>
          </header>
          <main className="app-main">{children}</main>
        </div>
      </body>
    </html>
  );
}
