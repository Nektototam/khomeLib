'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Button } from '@/components/ui/button';

type NavItem = {
  href: string;
  label: string;
  isActive: (pathname: string) => boolean;
};

const navItems: NavItem[] = [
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
  {
    href: '/admin/storage-roots',
    label: 'Оператор',
    isActive: (pathname) => pathname.startsWith('/admin'),
  },
];

export function AppNav() {
  const pathname = usePathname();

  return (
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
  );
}