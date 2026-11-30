import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { actOnToast, dismissToast, pauseToasts, resumeToasts, useToasts } from './toast';

/**
 * The toast stack, bottom centre of the window above everything else. Errors are announced at once (role alert);
 * notices such as "To-do removed · Undo" politely (role status). Hovering or focusing the stack holds the clocks.
 */
export function Toaster() {
  const toasts = useToasts();
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="gp-toasts"
      aria-label="Notifications"
      onMouseEnter={pauseToasts}
      onMouseLeave={resumeToasts}
      onFocus={pauseToasts}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) resumeToasts();
      }}
    >
      {toasts.map((t) => (
        <div key={t.id} className={`gp-toast gp-toast--${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
          {t.kind === 'error' && (
            <span className="gp-toast__icon">
              <Icon name="alert" size={16} />
            </span>
          )}
          {t.kind === 'success' && (
            <span className="gp-toast__icon">
              <Icon name="check" size={16} />
            </span>
          )}
          <span className="gp-toast__msg" dir="auto">
            {t.message}
          </span>
          {t.action && (
            <button type="button" className="gp-toast__action" onClick={() => actOnToast(t.id)}>
              {t.action.label}
            </button>
          )}
          <button type="button" className="gp-toast__close" aria-label="Dismiss" onClick={() => dismissToast(t.id)}>
            <Icon name="close" size={12} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
