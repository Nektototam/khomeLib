import type { ReactNode } from 'react';

import { AdminNav } from '@/components/admin/admin-nav';
import { requireAdminUser } from '@/lib/server/session';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdminUser('/admin');

  return (
    <div className="stack">
      <section className="panel panel-content stack">
        <span className="kicker">operator ui</span>
        <h2 className="detail-title">Управление библиотекой</h2>
        <p className="muted">
          Добавляйте и настраивайте источники, управляйте пользователями, запускайте scan,
          отслеживайте ingest events и фоновые задания.
        </p>
        <AdminNav />
      </section>
      {children}
    </div>
  );
}
