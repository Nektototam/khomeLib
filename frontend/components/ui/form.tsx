import * as React from 'react';

import { cn } from '@/lib/utils';

type FormGridProps = React.ComponentProps<'div'> & {
  columns?: 'default' | 'two';
};

function FormGrid({ className, columns = 'default', ...props }: FormGridProps) {
  return (
    <div
      data-slot="form-grid"
      className={cn('grid gap-4', columns === 'two' ? 'grid-cols-1 md:grid-cols-2' : '', className)}
      {...props}
    />
  );
}

type FormFieldProps = React.ComponentProps<'label'> & {
  fullWidth?: boolean;
};

function FormField({ className, fullWidth = false, ...props }: FormFieldProps) {
  return (
    <label
      data-slot="form-field"
      className={cn('grid gap-2', fullWidth ? 'md:col-span-2' : '', className)}
      {...props}
    />
  );
}

function FormLabel({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="form-label"
      className={cn('text-sm font-semibold leading-tight text-foreground', className)}
      {...props}
    />
  );
}

function FormHint({ className, ...props }: React.ComponentProps<'small'>) {
  return (
    <small
      data-slot="form-hint"
      className={cn('text-sm leading-[1.45] text-muted', className)}
      {...props}
    />
  );
}

function FormError({ className, ...props }: React.ComponentProps<'small'>) {
  return (
    <small
      data-slot="form-error"
      className={cn('text-sm leading-[1.4] text-[var(--danger)]', className)}
      {...props}
    />
  );
}

function FormActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div data-slot="form-actions" className={cn('flex flex-wrap gap-3', className)} {...props} />
  );
}

export { FormActions, FormError, FormField, FormGrid, FormHint, FormLabel };
