import { LoadingState } from '@/components/ui/loading-state';

export default function Loading() {
  return (
    <LoadingState
      title="Открываем домашнюю библиотеку"
      description="Подготавливаем маршруты поиска, каталога, чтения и персонального контекста."
    />
  );
}
