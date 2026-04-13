import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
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
    <Card asChild className="notice-banner p-6">
      <Alert className="flex items-start gap-3" variant={toneVariant}>
        <Icon className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div className="grid gap-1.5">
          <AlertTitle>{title}</AlertTitle>
          {description ? (
            <AlertDescription className="muted">{description}</AlertDescription>
          ) : null}
        </div>
      </Alert>
    </Card>
  );
}
