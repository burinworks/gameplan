import type { ReactNode } from 'react';
import { CountValue } from './CountValue';

export interface PageProps {
  title: ReactNode;
  count?: number;
  breadcrumb?: ReactNode;
  toolbar?: ReactNode;
  actions?: ReactNode;
  roomy?: boolean;
  padded?: boolean;
  label?: string;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function Page({ title, count, breadcrumb, toolbar, actions, roomy, padded, label, className, bodyClassName, children }: PageProps) {
  return (
    <section className={`gp-page${className ? ` ${className}` : ''}`} aria-label={label ?? (typeof title === 'string' ? title : undefined)}>
      <header className={`gp-page__head${roomy ? ' gp-page__head--roomy' : ''}`}>
        <div className="gp-page__titles">
          {breadcrumb && <div className="gp-page__crumb">{breadcrumb}</div>}
          <h1 className="gp-page__title" dir="auto">
            {title}
            {count !== undefined && (
              <span className="gp-page__count">
                <CountValue value={count} />
              </span>
            )}
          </h1>
        </div>
        {toolbar && <div className="gp-page__toolbar">{toolbar}</div>}
        {actions && <div className="gp-page__actions">{actions}</div>}
      </header>
      <div className={`gp-page__body${padded ? ' gp-page__body--padded' : ''}${bodyClassName ? ` ${bodyClassName}` : ''}`}>{children}</div>
    </section>
  );
}
