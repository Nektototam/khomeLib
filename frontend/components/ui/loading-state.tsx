import { StatusCard } from '@/components/ui/status-card';

type LoadingStateProps = {
  title: string;
  description: string;
};

export function LoadingState({ title, description }: LoadingStateProps) {
  return <StatusCard kicker="загрузка" title={title} description={description} busy />;
}
