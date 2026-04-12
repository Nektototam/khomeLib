import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

type NoticeBannerProps = {
  tone?: 'success' | 'error' | 'info';
  title: string;
  description?: string;
};

export function NoticeBanner({ tone = 'info', title, description }: NoticeBannerProps) {
  const toneVariant = tone === 'error' ? 'destructive' : tone;
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info;

  return (
    <Alert
      className="notice-banner flex items-start gap-3 panel panel-content"
      variant={toneVariant}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
      <div className="grid gap-1.5">
        <AlertTitle>{title}</AlertTitle>
        {description ? <AlertDescription className="muted">{description}</AlertDescription> : null}
      </div>
    </Alert>
  );
}
