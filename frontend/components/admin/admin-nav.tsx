'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Button } from '@/components/ui/button';

const adminLinks = [
  { href: '/admin', label: 'Панель', isActive: (pathname: string) => pathname === '/admin' },
  {
    href: '/admin/storage-roots',
    label: 'Источники',
    isActive: (pathname: string) => pathname.startsWith('/admin/storage-roots'),
  },
  {
    href: '/admin/scan-jobs',
    label: 'Задания',
    isActive: (pathname: string) => pathname.startsWith('/admin/scan-jobs'),
  },
  {
    href: '/admin/ingest-events',
    label: 'Журнал',
    isActive: (pathname: string) => pathname.startsWith('/admin/ingest-events'),
  },
  {
    href: '/admin/users',
    label: 'Пользователи',
    isActive: (pathname: string) => pathname.startsWith('/admin/users'),
  },
];

export function AdminNav() {
  const pathname = usePathname() ?? '/admin';

  return (
    <nav className="admin-nav" aria-label="Навигация администратора">
      {adminLinks.map((link) => {
        const active = link.isActive(pathname);

        return (
          <Button key={link.href} asChild variant={active ? 'default' : 'secondary'} size="sm">
            <Link href={link.href} aria-current={active ? 'page' : undefined}>
              {link.label}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
