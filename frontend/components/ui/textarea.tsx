import * as React from 'react';

import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex min-h-28 w-full rounded-[var(--radius-md)] border border-input bg-white/95 px-4 py-3 text-base text-foreground shadow-xs transition-[border-color,box-shadow,background] outline-none placeholder:text-muted-foreground focus-visible:ring-4 focus-visible:ring-[rgba(47,111,94,0.06)] focus-visible:border-[rgba(47,111,94,0.22)] md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
