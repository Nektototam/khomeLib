import { LoadingState } from '@/components/ui/loading-state';

export default function AdminLoading() {
  return (
    <LoadingState
      title="Загружаем операторскую консоль"
      description="Подтягиваем состояние очередей, источников и диагностических событий."
    />
  );
}
