import Link from 'next/link';

import { Button } from '@/components/ui/button';

const adminLinks = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/users', label: 'Пользователи' },
  { href: '/admin/storage-roots', label: 'Источники' },
  { href: '/admin/scan-jobs', label: 'Scan jobs' },
  { href: '/admin/ingest-events', label: 'Ingest events' },
  { href: '/admin/eval', label: 'Eval' },
];

export function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Навигация администратора">
      {adminLinks.map((link) => (
        <Button key={link.href} asChild variant="secondary">
          <Link href={link.href}>{link.label}</Link>
        </Button>
      ))}
    </nav>
  );
}
