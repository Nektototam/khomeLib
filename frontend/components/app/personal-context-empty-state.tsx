import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export function PersonalContextEmptyState() {
  return (
    <Card asChild className="stack p-6">
      <section>
        <span className="kicker">личная библиотека</span>
        <h2 className="detail-title">Ваше личное пространство пока пусто</h2>
        <p className="muted">
          Откройте книгу и действительно продвиньтесь по тексту — тогда здесь появятся точки
          продолжения чтения, личные копии и полнотекстовый поиск по вашей библиотеке.
        </p>
        <div>
          <Button asChild>
            <Link href="/catalog">Перейти в каталог</Link>
          </Button>
        </div>
      </section>
    </Card>
  );
}
