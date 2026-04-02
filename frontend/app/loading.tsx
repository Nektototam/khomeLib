import { LoadingState } from '@/components/ui/loading-state';

export default function Loading() {
  return <LoadingState title="Загружаем каталог" description="Собираем данные из локального индекса." />;
}
