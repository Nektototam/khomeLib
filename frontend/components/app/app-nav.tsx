'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { AccountMenu } from '@/components/app/account-menu';
import { OPEN_COMMAND_PALETTE_EVENT } from '@/components/app/command-palette';
import { AdminNav } from '@/components/admin/admin-nav';
import { Button } from '@/components/ui/button';
import { getSearchShortcutHint } from '@/lib/keyboard-shortcut';
import type { ShellVariant } from '@/lib/shell';
import type { UserSummary } from '@/lib/types/auth';

type NavItem = {
  href: string;
  label: string;
  isActive: (pathname: string) => boolean;
};

const libraryNavItems: NavItem[] = [
  {
    href: '/',
    label: 'Чат',
    isActive: (pathname) => pathname === '/' || pathname === '/chat' || pathname.startsWith('/chat/'),
  },
  {
    href: '/catalog',
    label: 'Каталог',
    isActive: (pathname) =>
      pathname === '/catalog' ||
      (pathname.startsWith('/items/') && !pathname.includes('/read')),
  },
];

type AppNavProps = {
  currentUser: UserSummary | null;
  variant?: ShellVariant;
  appVersionLabel?: string;
  onOpenVersionDialog?: () => void;
};

function SearchButton() {
  const shortcut = getSearchShortcutHint();

  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-label={shortcut.ariaLabel}
      onClick={() => globalThis.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))}
    >
      Поиск <span aria-hidden="true" className="app-nav-kbd">{shortcut.visibleLabel}</span>
    </Button>
  );
}

export function AppNav({
  currentUser,
  variant = 'library',
  appVersionLabel,
  onOpenVersionDialog,
}: Readonly<AppNavProps>) {
  const pathname = usePathname() ?? '/';
  const items =
    variant === 'library' && currentUser
      ? [
          ...libraryNavItems,
          {
            href: '/me',
            label: 'Моё',
            isActive: (currentPathname: string) =>
              currentPathname === '/me' || currentPathname.startsWith('/me/'),
          },
        ]
      : libraryNavItems;

  return (
    <div className="app-nav-shell">
      {variant === 'library' ? (
        <nav className="app-nav" aria-label="Основная навигация">
          {items.map((item) => {
            const active = item.isActive(pathname);

            return (
              <Button key={item.href} asChild variant={active ? 'default' : 'secondary'} size="sm">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={active ? 'app-nav-link-active' : undefined}
                >
                  {item.label}
                </Link>
              </Button>
            );
          })}
        </nav>
      ) : null}
      {variant === 'operator' ? <AdminNav /> : null}
      <SearchButton />
      <AccountMenu
        currentUser={currentUser}
        appVersionLabel={appVersionLabel}
        onOpenVersionDialog={onOpenVersionDialog}
      />
    </div>
  );
}
