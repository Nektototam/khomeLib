import type { ReactNode } from 'react';

import { AdminNav } from '@/components/admin/admin-nav';
import { Card } from '@/components/ui/card';
import { requireAdminUser } from '@/lib/server/session';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdminUser('/admin');

  return (
    <div className="stack">
      <Card asChild className="stack p-6">
        <section>
          <span className="kicker">operator ui</span>
          <h2 className="detail-title">Управление библиотекой</h2>
          <p className="muted">
            Добавляйте и настраивайте источники, управляйте пользователями, запускайте scan,
            отслеживайте ingest events и фоновые задания.
          </p>
          <AdminNav />
        </section>
      </Card>
      {children}
    </div>
  );
}
