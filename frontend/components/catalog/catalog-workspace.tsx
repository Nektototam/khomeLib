import type { ReactNode } from 'react';

type CatalogWorkspaceProps = {
  children: ReactNode;
  busy?: boolean;
};

export function CatalogWorkspace({ children, busy = false }: Readonly<CatalogWorkspaceProps>) {
  return (
    <section className="catalog-workspace" aria-label="Каталог" aria-busy={busy || undefined}>
      {children}
    </section>
  );
}
