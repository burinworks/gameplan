import { Button } from './Button';
import { Icon, type IconName } from './Icon';

export interface EmptyStateProps {
  title: string;
  hint?: string;
  icon?: IconName;
  action?: { label: string; onClick: () => void };
  overlay?: boolean;
}

export function EmptyState({ title, hint, icon, action, overlay }: EmptyStateProps) {
  return (
    <div className={`gp-empty${overlay ? ' gp-empty--overlay' : ''}`}>
      <div className="gp-empty__body">
        <div className="gp-empty__part" style={{ ['--i' as string]: 0 }}>
          {icon && (
            <span className="gp-empty__icon">
              <Icon name={icon} size={20} />
            </span>
          )}
          <p className="gp-empty__title">{title}</p>
          {hint && <p className="gp-empty__hint">{hint}</p>}
        </div>
        {action && (
          <div className="gp-empty__part" style={{ ['--i' as string]: 1 }}>
            <Button variant="primary" label={action.label} onClick={action.onClick} />
          </div>
        )}
      </div>
    </div>
  );
}
