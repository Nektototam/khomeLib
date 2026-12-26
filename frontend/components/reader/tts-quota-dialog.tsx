'use client';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import type { TtsQuotaExceededDetails } from '@/lib/types/tts';

import { formatEstimatedCostUsd } from './tts-sync';

type TtsQuotaDialogProps = Readonly<{
  open: boolean;
  details: TtsQuotaExceededDetails | null;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}>;

export function TtsQuotaDialog({
  open,
  details,
  isSubmitting,
  onCancel,
  onConfirm,
}: TtsQuotaDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isSubmitting) {
          onCancel();
        }
      }}
    >
      <DialogContent aria-label="Превышен бесплатный лимит озвучивания">
        <DialogTitle>Превышен месячный лимит</DialogTitle>
        <DialogDescription>
          Бесплатный лимит озвучивания в этом месяце будет превышен. Подтвердите, если хотите
          продолжить платный синтез главы.
        </DialogDescription>

        {details ? (
          <dl className="my-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-[var(--surface-soft)] p-3 text-sm tabular-nums">
            <dt className="text-[var(--muted)]">Требуется для главы</dt>
            <dd className="m-0 text-right font-medium">
              {details.chars_required.toLocaleString('ru-RU')} симв.
            </dd>
            <dt className="text-[var(--muted)]">Остаток лимита</dt>
            <dd className="m-0 text-right font-medium">
              {details.chars_remaining.toLocaleString('ru-RU')} симв.
            </dd>
            <dt className="text-[var(--muted)]">Примерная стоимость</dt>
            <dd className="m-0 text-right font-semibold text-[var(--accent-strong)]">
              {formatEstimatedCostUsd(details.estimated_cost_usd)}
            </dd>
          </dl>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="ghost" disabled={isSubmitting} onClick={onCancel}>
            Отмена
          </Button>
          <Button type="button" variant="default" disabled={isSubmitting} onClick={onConfirm}>
            {isSubmitting ? 'Подготавливаем…' : 'Продолжить озвучивание'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
