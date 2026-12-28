'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Copy, RefreshCw, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  formatVersionDiagnostic,
  hasVersionMismatch,
  useAristotleHealth,
} from '@/lib/version-info';

async function copyDiagnosticText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function reloadAppWithSwUpdate(): void {
  const reload = () => {
    window.location.reload();
  };
  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.getRegistration) {
    void navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => undefined)
      .finally(reload);
    return;
  }
  reload();
}

function getApiStatusPresentation(
  apiVersion: string | null,
  status: 'unknown' | 'healthy' | 'down',
  isFetching: boolean,
  mismatch: boolean,
) {
  const label = apiVersion
    ? `v${apiVersion}`
    : isFetching || status === 'unknown'
      ? 'Проверка…'
      : 'Недоступен';

  const dotClass = mismatch
    ? 'bg-amber-500'
    : apiVersion
      ? 'bg-emerald-600'
      : status === 'down'
        ? 'bg-destructive'
        : 'bg-muted-foreground/50';

  return { label, dotClass };
}

type BrandVersionHoverCardProps = {
  appVersionLabel: string;
  children: ReactNode;
  onOpenDetails?: () => void;
};

export function BrandVersionHoverCard({
  appVersionLabel,
  children,
  onOpenDetails,
}: Readonly<BrandVersionHoverCardProps>) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const { apiVersion, status, isFetching } = useAristotleHealth({ enabled: open });

  const mismatch = hasVersionMismatch(appVersionLabel, apiVersion);
  const apiStatus = getApiStatusPresentation(apiVersion, status, isFetching, mismatch);

  useEffect(() => {
    return () => {
      if (openTimer.current !== null) window.clearTimeout(openTimer.current);
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const scheduleOpen = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (open) return;
    openTimer.current = window.setTimeout(() => setOpen(true), 220);
  };

  const scheduleClose = () => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    closeTimer.current = window.setTimeout(() => setOpen(false), 150);
  };

  const handleCopy = async () => {
    const ok = await copyDiagnosticText(formatVersionDiagnostic(appVersionLabel, apiVersion));
    if (ok) setCopied(true);
  };

  return (
    <div
      className="relative inline-flex min-w-0"
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
      onFocus={scheduleOpen}
      onBlur={scheduleClose}
    >
      {children}
      {open ? (
        <div
          role="tooltip"
          className="absolute left-0 top-full z-50 mt-2 w-64 space-y-2.5 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold text-foreground">Аристотель</span>
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {appVersionLabel}
            </span>
          </div>

          <div className="space-y-1.5 border-y border-border py-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Веб</span>
              <span className="font-mono tabular-nums text-foreground">{appVersionLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">API</span>
              <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-foreground">
                <span
                  className={cn('h-1.5 w-1.5 shrink-0 rounded-full', apiStatus.dotClass)}
                  aria-hidden
                />
                {apiStatus.label}
              </span>
            </div>
          </div>

          {mismatch && apiVersion ? (
            <div className="space-y-1.5 rounded-lg bg-amber-500/12 px-2.5 py-2 text-xs">
              <div className="flex items-center gap-1.5 font-medium text-amber-800">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>Доступно обновление</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 w-full text-xs"
                onClick={reloadAppWithSwUpdate}
              >
                Обновить
              </Button>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => void handleCopy()}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden />
              )}
              <span>{copied ? 'Скопировано' : 'Скопировать'}</span>
            </Button>
            {onOpenDetails ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setOpen(false);
                  onOpenDetails();
                }}
              >
                Подробнее
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type AppVersionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  appVersionLabel: string;
};

export function AppVersionDialog({
  open,
  onOpenChange,
  appVersionLabel,
}: Readonly<AppVersionDialogProps>) {
  const { apiVersion, status, isFetching, refetch } = useAristotleHealth({ enabled: open });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    void refetch();
  }, [open, refetch]);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const mismatch = hasVersionMismatch(appVersionLabel, apiVersion);
  const apiStatus = getApiStatusPresentation(apiVersion, status, isFetching, mismatch);

  const handleCopy = async () => {
    const ok = await copyDiagnosticText(formatVersionDiagnostic(appVersionLabel, apiVersion));
    if (ok) setCopied(true);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <DialogTitle>О приложении</DialogTitle>
            <DialogDescription>Сведения о сборке и версии сервиса Аристотель</DialogDescription>
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Закрыть"
              className="h-9 w-9 shrink-0 p-0"
            >
              <X className="h-4 w-4" aria-hidden />
            </Button>
          </DialogClose>
        </div>

        <div className="divide-y divide-border border-y border-border text-sm">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-muted-foreground">Веб</span>
            <span className="font-mono font-medium tabular-nums text-foreground">
              {appVersionLabel}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="text-muted-foreground">API</span>
            <span className="inline-flex items-center gap-2 font-mono font-medium tabular-nums text-foreground">
              <span
                className={cn('h-2 w-2 shrink-0 rounded-full', apiStatus.dotClass)}
                aria-hidden
              />
              {apiStatus.label}
            </span>
          </div>
        </div>

        {mismatch && apiVersion ? (
          <div className="space-y-2 rounded-xl bg-amber-500/12 p-3">
            <div className="flex items-start gap-2 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden />
              <div className="min-w-0 space-y-1">
                <p className="font-medium text-foreground">Доступно обновление</p>
                <p className="text-xs text-muted-foreground">
                  Версии веб-приложения ({appVersionLabel}) и API (v{apiVersion}) различаются.
                  Обновите страницу, чтобы загрузить новую сборку.
                </p>
              </div>
            </div>
            <Button type="button" size="sm" className="w-full" onClick={reloadAppWithSwUpdate}>
              Обновить
            </Button>
          </div>
        ) : null}

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={() => void handleCopy()}
          >
            {copied ? (
              <Check className="h-4 w-4 text-emerald-700" aria-hidden />
            ) : (
              <Copy className="h-4 w-4" aria-hidden />
            )}
            <span>{copied ? 'Скопировано' : 'Скопировать'}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden />
            <span>Проверить API</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
