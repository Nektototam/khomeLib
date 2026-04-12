import { Card } from '@/components/ui/card';

type LoadingStateProps = {
  title: string;
  description: string;
};

export function LoadingState({ title, description }: LoadingStateProps) {
  return (
    <Card asChild className="grid gap-4 p-6" aria-busy="true">
      <section>
        <span className="kicker">loading</span>
        <h2 className="text-2xl font-semibold leading-tight">{title}</h2>
        <p className="text-muted leading-relaxed">{description}</p>
      </section>
    </Card>
  );
}
