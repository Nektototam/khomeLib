import Link from 'next/link';

const adminLinks = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/storage-roots', label: 'Источники' },
  { href: '/admin/scan-jobs', label: 'Scan jobs' },
  { href: '/admin/ingest-events', label: 'Ingest events' },
];

export function AdminNav() {
  return (
    <nav className="admin-nav" aria-label="Навигация администратора">
      {adminLinks.map((link) => (
        <Link key={link.href} href={link.href} className="link-button secondary">
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
