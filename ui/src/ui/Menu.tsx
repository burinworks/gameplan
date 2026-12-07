import { useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';
import { Popover } from './Popover';

export interface MenuItem {
  label: string;
  onSelect?: () => void;
  href?: string;
  danger?: boolean;
  checked?: boolean;
  leading?: ReactNode;
}

export interface MenuProps {
  trigger: ReactNode;
  label: string;
  items: MenuItem[];
  align?: 'start' | 'end';
  triggerClassName?: string;
  matchWidth?: boolean;
}

export function Menu({ trigger, label, items, align = 'end', triggerClassName, matchWidth }: MenuProps) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const pick = (fn?: () => void) => {
    setOpen(false);
    fn?.();
  };

  return (
    <>
      <button ref={btn} type="button" className={triggerClassName ?? 'gp-btn gp-btn--icon'} aria-label={label} onClick={() => setOpen((o) => !o)}>
        {trigger}
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} label={label} align={align} matchWidth={matchWidth}>
        {items.map((it) =>
          it.href ? (
            <a key={it.label} role="menuitem" className="gp-menu__item" href={it.href} target="_blank" rel="noopener noreferrer" tabIndex={-1} onClick={() => pick()}>
              {it.label}
            </a>
          ) : (
            <button
              key={it.label}
              type="button"
              role={it.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={it.checked}
              tabIndex={-1}
              className={`gp-menu__item${it.danger ? ' is-danger' : ''}`}
              onClick={() => pick(it.onSelect)}
            >
              {it.leading}
              <span className="gp-menu__label">{it.label}</span>
              {it.checked && <Icon name="check" size={14} />}
            </button>
          ),
        )}
      </Popover>
    </>
  );
}
