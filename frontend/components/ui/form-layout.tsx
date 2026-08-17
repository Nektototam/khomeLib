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

function FormActions({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="form-actions" className={cn('flex flex-wrap gap-3', className)} {...props} />;
}

type FieldProps = React.ComponentProps<'label'> & {
  fullWidth?: boolean;
};

/** Layout-only field for native GET/filter forms (not react-hook-form). */
function Field({ className, fullWidth = false, ...props }: FieldProps) {
  return (
    <label
      data-slot="field"
      className={cn('grid gap-2', fullWidth ? 'md:col-span-2' : '', className)}
      {...props}
    />
  );
}

function FieldLabel({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="field-label"
      className={cn('text-sm font-semibold leading-tight text-foreground', className)}
      {...props}
    />
  );
}

export { Field, FieldLabel, FormActions, FormGrid };
