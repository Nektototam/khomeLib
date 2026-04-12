'use client';

import { Info } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type InfoTipProps = {
  content: string;
  label?: string;
  className?: string;
};

export function InfoTip({ content, label = 'Подробнее', className }: Readonly<InfoTipProps>) {
  return (
    <span className={cn('info-tip', className)}>
      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button type="button" className="info-tip-trigger" title={content}>
              <span role="img" aria-label={label} title={content}>
                <Info size={14} strokeWidth={2} aria-hidden="true" />
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent className="info-tip-content" side="top" align="center">
            {content}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </span>
  );
}
