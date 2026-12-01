'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

type GlobalErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  return (
    <html lang="ru">
      <body className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <Card className="w-full max-w-md space-y-4 p-6 text-center">
          <h1 className="text-xl font-semibold">Произошла непредвиденная ошибка</h1>
          <p className="text-sm text-muted-foreground">
            {error.digest
              ? `Код инцидента: ${error.digest}. Попробуйте повторить действие.`
              : 'Попробуйте обновить экран или повторить последнее действие.'}
          </p>
          <div className="flex justify-center gap-3">
            <Button type="button" onClick={() => reset()}>
              Повторить
            </Button>
          </div>
        </Card>
      </body>
    </html>
  );
}
