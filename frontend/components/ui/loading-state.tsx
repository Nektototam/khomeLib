type LoadingStateProps = {
  title: string;
  description: string;
};

export function LoadingState({ title, description }: LoadingStateProps) {
  return (
    <section className="panel panel-content stack" aria-busy="true">
      <span className="kicker">loading</span>
      <h2>{title}</h2>
      <p className="muted">{description}</p>
    </section>
  );
}
