import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { inboxLines } from '../../../src/domain/inbox-text';
import { Icon, type IconName } from './Icon';
import './capture-input.css';

export interface CaptureInputProps {
  value: string;
  onChange(v: string): void;
  onSubmit(): void;
  label: string;
  placeholder: string;
  icon?: IconName | ReactNode;
  submitHint?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  look?: 'form' | 'quiet' | 'bar';
  inputRef?: Ref<HTMLTextAreaElement>;
  variant?: 'overlay' | 'inline';
  escapeBlurs?: boolean;
  trailing?: ReactNode;
}

const MIN_LINES = { overlay: 6, inline: 3 } as const;

function assignRef<T>(ref: Ref<T> | undefined, el: T | null) {
  if (typeof ref === 'function') ref(el);
  else if (ref) (ref as { current: T | null }).current = el;
}

function Keycap({ children }: { children: ReactNode }) {
  return (
    <span className="gp-capture__key" aria-hidden="true">
      {children}
    </span>
  );
}

export function CaptureInput({
  value,
  onChange,
  onSubmit,
  label,
  placeholder,
  icon,
  submitHint,
  disabled,
  autoFocus,
  className,
  look = 'form',
  inputRef,
  variant = 'overlay',
  escapeBlurs,
  trailing,
}: CaptureInputProps) {
  const ta = useRef<HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(false);
  const inline = variant === 'inline';
  const hasBreak = value.includes('\n');
  const multiline = inline || hasBreak;
  const expanded = !inline && hasBreak && focused;
  const tall = inline || expanded;
  const extra = hasBreak ? Math.max(0, inboxLines(value).length - 1) : 0;

  const setRef = useCallback(
    (el: HTMLTextAreaElement | null) => {
      ta.current = el;
      assignRef(inputRef, el);
    },
    [inputRef],
  );

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    if (!tall) {
      el.style.height = '';
      el.scrollTop = 0;
      return;
    }
    const lh = parseFloat(getComputedStyle(el).lineHeight) || 18;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, lh * MIN_LINES[variant])}px`;
  }, [value, tall, variant]);

  const iconNode = typeof icon === 'string' ? <Icon name={icon as IconName} size={14} /> : icon;
  const blank = value.trim() === '';

  const cls = ['gp-capture', `gp-capture--${look}`, multiline && 'is-multiline', expanded && 'is-expanded', inline && 'is-inline', className].filter(Boolean).join(' ');

  return (
    <div className={cls}>
      <div className="gp-capture__box">
        {iconNode && <span className="gp-capture__icon">{iconNode}</span>}
        <textarea
          ref={setRef}
          className="gp-capture__input"
          rows={1}
          wrap={tall ? 'soft' : 'off'}
          dir="auto"
          aria-label={label}
          aria-multiline="true"
          value={value}
          placeholder={placeholder}
          autoFocus={autoFocus}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              e.preventDefault();
              onSubmit();
            } else if (e.key === 'Escape' && (expanded || escapeBlurs)) {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
            }
          }}
        />
        {!tall && extra > 0 && <span className="gp-capture__more">+{extra} {extra === 1 ? 'line' : 'lines'}</span>}
        {trailing}
        {!trailing && !multiline && !blank && (
          <button type="button" className="gp-capture__hint" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={onSubmit}>
            {submitHint}
            <Keycap>
              <Icon name="enter" size={11} />
            </Keycap>
          </button>
        )}
        {tall && (
          <div className="gp-capture__hints">
            <button type="button" className="gp-capture__hint" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={onSubmit} disabled={blank}>
              <Keycap>
                <Icon name="enter" size={11} />
              </Keycap>
              <span>Add</span>
            </button>
            <span className="gp-capture__dot" aria-hidden="true">
              ·
            </span>
            <span className="gp-capture__hint is-static">
              <Keycap>⇧</Keycap>
              <Keycap>
                <Icon name="enter" size={11} />
              </Keycap>
              <span>New line</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
