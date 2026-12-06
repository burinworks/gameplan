import type { TodoState } from '../api/types';

export interface CheckboxProps {
  checked: boolean;
  state?: TodoState;
  tone?: 'ok' | 'review';
  onChange: (v: boolean) => void;
  label: string;
}

export function Checkbox({ checked, state, tone = 'ok', onChange, label }: CheckboxProps) {
  const locked = state === 'locked';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={locked || undefined}
      tabIndex={locked ? -1 : 0}
      className={`gp-check gp-check--${tone}${checked ? ' is-checked' : ''}${locked ? ' is-locked' : ''}`}
      onClick={() => {
        if (!locked) onChange(!checked);
      }}
    >
      <svg className="gp-check__mark" width="11" height="11" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} />
      </svg>
    </button>
  );
}
