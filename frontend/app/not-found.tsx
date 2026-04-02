import Link from 'next/link';

import { EmptyState } from '@/components/ui/empty-state';

export default function NotFound() {
  return (
    <EmptyState
      title="Материал не найден"
      description="Запись могла быть удалена, скрыта или ссылка устарела."
      action={
        <Link href="/" className="link-button">
          Вернуться в каталог
        </Link>
      }
    />
  );
}
