import * as React from 'react';

import { cn } from '@/lib/utils';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex min-h-[46px] w-full rounded-full border border-input bg-white/95 px-4 py-2 text-base text-foreground shadow-xs transition-[border-color,box-shadow,background] outline-none placeholder:text-muted-foreground focus-visible:ring-4 focus-visible:ring-[rgba(47,111,94,0.06)] focus-visible:border-[rgba(47,111,94,0.22)] md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
