import { Info } from 'lucide-react';

import { cn } from '@/lib/utils';

type InfoTipProps = {
  content: string;
  label?: string;
  className?: string;
};

export function InfoTip({ content, label = 'Подробнее', className }: Readonly<InfoTipProps>) {
  return (
    <span className={cn('info-tip', className)}>
      <span className="info-tip-trigger" role="img" aria-label={label} title={content} tabIndex={0}>
        <Info size={14} strokeWidth={2} aria-hidden="true" />
      </span>
    </span>
  );
}
