import type { ReactNode } from 'react';

export interface ChipProps {
  children: ReactNode;
  tone?: 'neutral' | 'ok' | 'risk' | 'review' | 'accent';
  dot?: boolean;
}

export function Chip({ children, tone = 'neutral', dot }: ChipProps) {
  return (
    <span className={`gp-chip gp-chip--${tone}${dot ? ' gp-chip--dot' : ''}`}>
      {dot && <span className="gp-chip__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
