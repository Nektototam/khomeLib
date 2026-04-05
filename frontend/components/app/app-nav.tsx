'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { AccountMenu } from '@/components/app/account-menu';
import { Button } from '@/components/ui/button';
import type { UserSummary } from '@/lib/types/auth';

type NavItem = {
  href: string;
  label: string;
  isActive: (pathname: string) => boolean;
};

const publicNavItems: NavItem[] = [
  {
    href: '/',
    label: 'Главная',
    isActive: (pathname) => pathname === '/',
  },
  {
    href: '/catalog',
    label: 'Каталог',
    isActive: (pathname) => pathname === '/catalog' || pathname.startsWith('/items/'),
  },
];

type AppNavProps = {
  currentUser: UserSummary | null;
};

export function AppNav({ currentUser }: AppNavProps) {
  const pathname = usePathname();
  const navItems = currentUser
    ? [
        ...publicNavItems,
        {
          href: '/me/search',
          label: 'Личный поиск',
          isActive: (currentPathname: string) => currentPathname.startsWith('/me/search'),
        },
      ]
    : publicNavItems;

  return (
    <div className="app-nav-shell">
      <nav className="app-nav" aria-label="Основная навигация">
        {navItems.map((item) => {
          const active = item.isActive(pathname);

          return (
            <Button key={item.href} asChild variant={active ? 'default' : 'secondary'}>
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
      <AccountMenu currentUser={currentUser} />
    </div>
  );
}