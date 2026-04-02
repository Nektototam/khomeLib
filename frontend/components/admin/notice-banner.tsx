type NoticeBannerProps = {
  tone?: 'success' | 'error' | 'info';
  title: string;
  description?: string;
};

export function NoticeBanner({
  tone = 'info',
  title,
  description,
}: NoticeBannerProps) {
  return (
    <section className={`panel panel-content notice-banner ${tone}`}>
      <div className="stack">
        <strong>{title}</strong>
        {description ? <span className="muted">{description}</span> : null}
      </div>
    </section>
  );
}
