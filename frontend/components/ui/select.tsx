import * as React from 'react';

import { cn } from '@/lib/utils';

function Select({ className, children, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      data-slot="select"
      className={cn(
        'flex min-h-[46px] w-full rounded-full border border-input bg-white/95 px-4 py-2 text-base text-foreground shadow-xs transition-[border-color,box-shadow,background] outline-none focus-visible:ring-4 focus-visible:ring-[rgba(47,111,94,0.06)] focus-visible:border-[rgba(47,111,94,0.22)] md:text-sm',
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export { Select };
