'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { AppNav } from '@/components/app/app-nav';
import { AppVersionDialog, BrandVersionHoverCard } from '@/components/app/app-version-info';
import { Card } from '@/components/ui/card';
import { getShellVariant, type ShellVariant } from '@/lib/shell';
import type { UserSummary } from '@/lib/types/auth';
import { cn } from '@/lib/utils';

type AppShellProps = {
  currentUser: UserSummary | null;
  appVersionLabel: string;
  children: ReactNode;
};

function AppBrand({
  variant,
  appVersionLabel,
  onOpenVersionDialog,
}: {
  variant: ShellVariant;
  appVersionLabel: string;
  onOpenVersionDialog: () => void;
}) {
  const isOperator = variant === 'operator';

  return (
    <div className="app-brand-group">
      <BrandVersionHoverCard
        appVersionLabel={appVersionLabel}
        onOpenDetails={onOpenVersionDialog}
      >
        <Link
          href={isOperator ? '/admin' : '/'}
          className="app-brand"
          aria-label={isOperator ? 'Аристотель — операторская консоль' : 'Аристотель — на главную'}
        >
          <span className="app-brand-mark">Аристотель</span>
          {isOperator ? <span className="app-brand-mode">оператор</span> : null}
        </Link>
      </BrandVersionHoverCard>
      <button
        type="button"
        className="app-brand-version app-brand-version-trigger"
        title={`Версия сборки: ${appVersionLabel}`}
        aria-label={`Версия приложения ${appVersionLabel}. Открыть сведения о сборке`}
        onClick={onOpenVersionDialog}
      >
        {appVersionLabel}
      </button>
    </div>
  );
}

function LibraryFooter({
  appVersionLabel,
  onOpenVersionDialog,
}: {
  appVersionLabel: string;
  onOpenVersionDialog: () => void;
}) {
  return (
    <footer className="app-footer" aria-label="Подвал библиотеки">
      <div className="app-footer-grid">
        <div className="app-footer-copy">
          <strong className="app-footer-title">Два поиска</strong>
          <p className="app-footer-summary">
            Каталог ищет по карточкам: название, авторы, серия. Личный поиск — по тексту ваших книг.
          </p>
        </div>
        <nav className="app-footer-nav" aria-label="Разделы поиска">
          <Link href="/catalog">Каталог</Link>
          <Link href="/me/search">Личный поиск</Link>
          <Link href="/">Чат</Link>
        </nav>
        <div className="app-footer-meta">
          <button
            type="button"
            className="app-footer-version-trigger"
            aria-label={`Версия приложения ${appVersionLabel}. Открыть сведения о сборке`}
            onClick={onOpenVersionDialog}
          >
            {appVersionLabel}
          </button>
        </div>
      </div>
    </footer>
  );
}

function shouldShowLibraryFooter(pathname: string): boolean {
  return pathname !== '/login' && pathname !== '/register';
}

function OperatorFooter({
  appVersionLabel,
  onOpenVersionDialog,
}: {
  appVersionLabel: string;
  onOpenVersionDialog: () => void;
}) {
  return (
    <footer className="app-footer app-footer-operator" aria-label="Подвал операторской консоли">
      <button
        type="button"
        className="app-version-badge app-footer-version-trigger"
        aria-label={`Версия приложения ${appVersionLabel}. Открыть сведения о сборке`}
        onClick={onOpenVersionDialog}
      >
        {appVersionLabel}
      </button>
      <nav className="app-footer-operator-nav" aria-label="Выход из операторской консоли">
        <Link href="/">К чату</Link>
        <Link href="/catalog">К каталогу</Link>
      </nav>
    </footer>
  );
}

function AppTopbar({
  variant,
  currentUser,
  appVersionLabel,
  onOpenVersionDialog,
}: {
  variant: ShellVariant;
  currentUser: UserSummary | null;
  appVersionLabel: string;
  onOpenVersionDialog: () => void;
}) {
  const inner = (
    <>
      <AppBrand
        variant={variant}
        appVersionLabel={appVersionLabel}
        onOpenVersionDialog={onOpenVersionDialog}
      />
      <div className="app-topbar-actions">
        <AppNav
          currentUser={currentUser}
          variant={variant}
          appVersionLabel={appVersionLabel}
          onOpenVersionDialog={onOpenVersionDialog}
        />
      </div>
    </>
  );

  if (variant === 'companion' || variant === 'reader') {
    return <header className="app-topbar">{inner}</header>;
  }

  return (
    <Card asChild className="app-topbar">
      <header>{inner}</header>
    </Card>
  );
}

export function AppShell({ currentUser, appVersionLabel, children }: Readonly<AppShellProps>) {
  const pathname = usePathname() ?? '/';
  const variant = getShellVariant(pathname);
  const [versionDialogOpen, setVersionDialogOpen] = useState(false);
  const openVersionDialog = () => setVersionDialogOpen(true);

  return (
    <div className={cn('app-shell', `app-shell-${variant}`)} data-shell={variant}>
      <a href="#main-content" className="skip-link">
        К содержимому
      </a>
      <AppTopbar
        variant={variant}
        currentUser={currentUser}
        appVersionLabel={appVersionLabel}
        onOpenVersionDialog={openVersionDialog}
      />
      <main id="main-content" className="app-main" tabIndex={-1}>
        {children}
      </main>
      {variant === 'operator' ? (
        <OperatorFooter
          appVersionLabel={appVersionLabel}
          onOpenVersionDialog={openVersionDialog}
        />
      ) : null}
      {variant === 'library' && shouldShowLibraryFooter(pathname) ? (
        <LibraryFooter
          appVersionLabel={appVersionLabel}
          onOpenVersionDialog={openVersionDialog}
        />
      ) : null}
      <AppVersionDialog
        open={versionDialogOpen}
        onOpenChange={setVersionDialogOpen}
        appVersionLabel={appVersionLabel}
      />
    </div>
  );
}
