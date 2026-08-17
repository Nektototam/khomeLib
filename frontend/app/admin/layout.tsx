import type { ReactNode } from 'react';

import { requireAdminUser } from '@/lib/server/session';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdminUser('/admin');

  return children;
}
