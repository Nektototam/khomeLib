import type { ReactNode } from 'react';

import { AdminNav } from '@/components/admin/admin-nav';
import { AdminSectionCard } from '@/components/admin/admin-shell';
import { requireAdminUser } from '@/lib/server/session';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdminUser('/admin');

  return (
    <div className="stack">
      <AdminSectionCard
        kicker="operator ui"
        title="Управление библиотекой"
        summary="Добавляйте и настраивайте источники, управляйте пользователями, запускайте scan, отслеживайте ingest events и фоновые задания."
      >
        <AdminNav />
      </AdminSectionCard>
      {children}
    </div>
  );
}
