import * as React from 'react';

import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type AdminPageShellProps = React.ComponentPropsWithoutRef<'div'>;

type AdminPageActionsProps = React.ComponentPropsWithoutRef<'div'>;

type AdminPageHeroProps = Omit<React.ComponentPropsWithoutRef<'section'>, 'title'> & {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  summary?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  cardClassName?: string;
  headerClassName?: string;
  copyClassName?: string;
  actionsClassName?: string;
  summaryClassName?: string;
  titleAs?: 'h1' | 'h2' | 'h3';
};

type AdminSectionCardProps = Omit<React.ComponentPropsWithoutRef<'section'>, 'title'> & {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  summary?: React.ReactNode;
  actions?: React.ReactNode;
  cardClassName?: string;
  headerClassName?: string;
  copyClassName?: string;
  titleClassName?: string;
  summaryClassName?: string;
  titleAs?: 'h2' | 'h3' | 'h4';
};

function AdminPageShell({ className, ...props }: AdminPageShellProps) {
  return <div className={cn('stack admin-page-shell', className)} {...props} />;
}

function AdminPageActions({ className, ...props }: AdminPageActionsProps) {
  return <div className={cn('admin-page-actions', className)} {...props} />;
}

function AdminPageHero({
  kicker,
  title,
  summary,
  meta,
  actions,
  aside,
  cardClassName,
  headerClassName,
  copyClassName,
  actionsClassName,
  summaryClassName,
  titleAs = 'h1',
  children,
  className,
  ...props
}: AdminPageHeroProps) {
  const TitleTag = titleAs;

  return (
    <Card asChild className={cn('stack admin-hero p-6', cardClassName)}>
      <section className={className} {...props}>
        <div className={cn('admin-section-header', headerClassName)}>
          <div className={cn('stack admin-hero-copy', copyClassName)}>
            {kicker ? <span className="kicker">{kicker}</span> : null}
            <TitleTag className="detail-title">{title}</TitleTag>
            {summary ? (
              <p className={cn('card-summary admin-page-summary', summaryClassName)}>{summary}</p>
            ) : null}
            {meta ? <div className="meta-list admin-context-list">{meta}</div> : null}
          </div>
          {aside ??
            (actions ? (
              <div className={cn('admin-actions-group admin-hero-actions', actionsClassName)}>
                {actions}
              </div>
            ) : null)}
        </div>
        {children}
      </section>
    </Card>
  );
}

function AdminSectionCard({
  kicker,
  title,
  summary,
  actions,
  cardClassName,
  headerClassName,
  copyClassName,
  titleClassName,
  summaryClassName,
  titleAs = 'h2',
  children,
  className,
  ...props
}: AdminSectionCardProps) {
  const TitleTag = titleAs;

  return (
    <Card asChild className={cn('stack p-6', cardClassName)}>
      <section className={className} {...props}>
        <div className={cn('admin-section-header', headerClassName)}>
          <div className={cn('stack compact-gap', copyClassName)}>
            {kicker ? <span className="kicker">{kicker}</span> : null}
            <TitleTag className={cn('detail-title', titleClassName)}>{title}</TitleTag>
            {summary ? (
              <p className={cn('card-summary admin-section-summary', summaryClassName)}>{summary}</p>
            ) : null}
          </div>
          {actions ? <div className="admin-actions-group">{actions}</div> : null}
        </div>
        {children}
      </section>
    </Card>
  );
}

export { AdminPageActions, AdminPageHero, AdminPageShell, AdminSectionCard };