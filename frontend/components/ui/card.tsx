import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';

import { cn } from '@/lib/utils';

type CardProps = React.ComponentProps<'div'> & {
  asChild?: boolean;
};

function Card({ className, asChild = false, ...props }: CardProps) {
  const Comp = asChild ? Slot : 'div';

  return (
    <Comp
      data-slot="card"
      className={cn(
        'rounded-[var(--radius-lg)] border border-border bg-[var(--surface)] shadow-[var(--shadow)] backdrop-blur-[18px]',
        className,
      )}
      {...props}
    />
  );
}

export { Card };
