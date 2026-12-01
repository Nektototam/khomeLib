import { render, screen } from '@testing-library/react';
import { type LegacyColumnDef as ColumnDef } from '@tanstack/react-table/legacy';
import { describe, expect, it } from 'vitest';

import { DataTable } from '@/components/ui/data-table';
import { formatAdminDateTime } from '@/lib/formatters/admin-datetime';

type Row = {
  id: string;
  name: string;
};

const columns: ColumnDef<Row>[] = [
  {
    accessorKey: 'name',
    header: 'Имя',
    cell: ({ row }) => row.original.name,
  },
];

describe('formatAdminDateTime', () => {
  it('uses the empty label for missing values', () => {
    expect(formatAdminDateTime(null)).toBe('—');
    expect(formatAdminDateTime(undefined, 'ещё не входил')).toBe('ещё не входил');
    expect(formatAdminDateTime('')).toBe('—');
  });

  it('formats an ISO timestamp for the operator locale', () => {
    expect(formatAdminDateTime('2026-04-05T08:00:00Z')).not.toBe('—');
  });
});

describe('DataTable', () => {
  it('renders tanstack headers and row cells', () => {
    render(
      <DataTable
        columns={columns}
        data={[{ id: '1', name: 'Main NAS Library' }]}
        getRowId={(row) => row.id}
      />,
    );

    expect(screen.getByRole('columnheader', { name: 'Имя' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Main NAS Library' })).toBeInTheDocument();
  });
});
