import * as React from 'react';

import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type PageSectionProps = Omit<React.ComponentPropsWithoutRef<'section'>, 'className'> & {
  className?: string;
  sectionClassName?: string;
};

type SectionHeaderProps = {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  summary?: React.ReactNode;
  meta?: React.ReactNode;
  className?: string;
  copyClassName?: string;
  metaClassName?: string;
  titleClassName?: string;
  summaryClassName?: string;
  titleAs?: 'h1' | 'h2' | 'h3' | 'h4';
};

type EntryCardProps = {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  summary?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  titleClassName?: string;
  summaryClassName?: string;
};

type CardGridProps = React.ComponentPropsWithoutRef<'div'>;

type StackCardProps = React.HTMLAttributes<HTMLElement> & {
  as?: 'article' | 'section' | 'div';
  cardClassName?: string;
};

type PageHeroProps = Omit<React.ComponentPropsWithoutRef<'section'>, 'className'> & {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  summary?: React.ReactNode;
  features?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
  sectionClassName?: string;
  copyClassName?: string;
  titleClassName?: string;
  summaryClassName?: string;
  asideClassName?: string;
};

function PageSection({ className, sectionClassName, children, ...props }: PageSectionProps) {
  return (
    <Card asChild className={cn('stack p-6', className)}>
      <section className={sectionClassName} {...props}>
        {children}
      </section>
    </Card>
  );
}

function SectionHeader({
  kicker,
  title,
  summary,
  meta,
  className,
  copyClassName,
  metaClassName,
  titleClassName = 'detail-title',
  summaryClassName,
  titleAs = 'h2',
}: SectionHeaderProps) {
  const TitleTag = titleAs;

  return (
    <div className={cn('section-heading', className)}>
      <div className={cn('stack compact-gap section-heading-copy', copyClassName)}>
        {kicker ? <span className="kicker">{kicker}</span> : null}
        <TitleTag className={titleClassName}>{title}</TitleTag>
        {summary ? (
          <p className={cn('card-summary section-summary-text', summaryClassName)}>{summary}</p>
        ) : null}
      </div>
      {meta ? <div className={cn('section-heading-meta', metaClassName)}>{meta}</div> : null}
    </div>
  );
}

function EntryCard({
  kicker,
  title,
  summary,
  actions,
  children,
  className,
  titleClassName = 'hub-entry-title',
  summaryClassName,
}: EntryCardProps) {
  return (
    <Card asChild className={cn('hub-entry-card stack p-6', className)}>
      <article>
        {kicker ? <span className="kicker">{kicker}</span> : null}
        <h3 className={titleClassName}>{title}</h3>
        {summary ? <p className={cn('card-summary', summaryClassName)}>{summary}</p> : null}
        {children}
        {actions ? <div className="hub-entry-actions">{actions}</div> : null}
      </article>
    </Card>
  );
}

function CardGrid({ className, ...props }: CardGridProps) {
  return <div className={cn('grid cards', className)} {...props} />;
}

function StackCard({
  as: Element = 'div',
  cardClassName,
  className,
  children,
  ...props
}: StackCardProps) {
  return (
    <Card className={cn('stack compact-gap p-6', cardClassName)}>
      <Element className={className} {...props}>
        {children}
      </Element>
    </Card>
  );
}

function PageHero({
  kicker,
  title,
  summary,
  features,
  actions,
  aside,
  className,
  sectionClassName,
  copyClassName,
  titleClassName = 'hero-title hub-title',
  summaryClassName = 'hero-summary',
  asideClassName,
  ...props
}: PageHeroProps) {
  return (
    <Card asChild className={cn('hero-panel hub-panel p-6', className)}>
      <section className={sectionClassName} {...props}>
        <div className="hero-grid hub-grid">
          <div className={cn('stack hero-copy hub-copy', copyClassName)}>
            {kicker ? <span className="kicker">{kicker}</span> : null}
            <h1 className={titleClassName}>{title}</h1>
            {summary ? <p className={summaryClassName}>{summary}</p> : null}
            {features}
            {actions ? <div className="hub-actions-row">{actions}</div> : null}
          </div>
          {aside ? (
            <div className={cn('hero-search-card hub-search-card', asideClassName)}>{aside}</div>
          ) : null}
        </div>
      </section>
    </Card>
  );
}

export { CardGrid, EntryCard, PageHero, PageSection, SectionHeader, StackCard };
