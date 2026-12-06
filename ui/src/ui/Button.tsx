import type { MouseEvent } from 'react';
import { Icon, type IconName } from './Icon';
import { Tooltip } from './Tooltip';

export interface ButtonProps {
  variant: 'primary' | 'secondary' | 'quiet' | 'icon';
  label?: string;
  icon?: IconName;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  tooltip?: string;
  className?: string;
  type?: 'button' | 'submit';
}

export function Button({ variant, label, icon, onClick, disabled, tooltip, className, type = 'button' }: ButtonProps) {
  if (variant === 'icon' && !label) console.error('Button: the icon variant requires a label (used as aria-label)');
  const isIcon = variant === 'icon';
  const btn = (
    <button type={type} className={`gp-btn gp-btn--${variant}${className ? ` ${className}` : ''}`} onClick={onClick} disabled={disabled} aria-label={isIcon ? label : undefined}>
      {icon && <Icon name={icon} size={isIcon || variant === 'quiet' ? 14 : 16} />}
      {!isIcon && label}
    </button>
  );
  if (!tooltip) return btn;
  return <Tooltip label={tooltip}>{disabled ? <span className="gp-tip-wrap">{btn}</span> : btn}</Tooltip>;
}
