import Link from 'next/link';

import { Button } from '@/components/ui/button';

export function PersonalContextEmptyState() {
  return (
    <section className="panel panel-content stack">
      <span className="kicker">personal library</span>
      <h2 className="detail-title">Ваше личное пространство пока пусто</h2>
      <p className="muted">
        Откройте книгу и действительно продвиньтесь по тексту — тогда здесь появятся точки продолжения чтения, личные копии и полнотекстовый поиск по вашей библиотеке.
      </p>
      <div>
        <Button asChild>
          <Link href="/catalog">Перейти в каталог</Link>
        </Button>
      </div>
    </section>
  );
}
