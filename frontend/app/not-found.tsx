import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export default function NotFound() {
  return (
    <EmptyState
      title="Материал не найден"
      description="Карточка могла быть удалена, скрыта или ссылка устарела."
      action={
        <Button asChild>
          <Link href="/catalog">Вернуться в каталог</Link>
        </Button>
      }
    />
  );
}
