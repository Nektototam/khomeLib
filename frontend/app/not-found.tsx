import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export default function NotFound() {
  return (
    <EmptyState
      title="Материал не найден"
      description="Карточка могла быть удалена, скрыта или ссылка устарела."
      action={
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/">К разговору</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/catalog">В каталог</Link>
          </Button>
        </div>
      }
    />
  );
}
