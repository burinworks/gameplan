import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { api, ApiError } from '../../api/client';
import { useHome } from '../../api/hooks';
import { paths } from '../../app/routes';
import { native } from '../../shell/native';
import './menubar.css';

const MAX_PLAN = 3;

/**
 * The menu bar popover (route /menubar, its own small window in the app): capture to Inbox, today's plan,
 * Needs review, and the way into the main window. Enter in the field captures and keeps the popover open.
 */
export function MenuBar() {
  const home = useHome();
  const field = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // The popover window is reused: each time it shows, start in the field.
  useEffect(() => {
    field.current?.focus();
    const onFocus = () => field.current?.focus();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // The window is as tall as the content.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => void native.fitPopover(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const capture = async () => {
    const t = text.trim();
    if (!t || sending) return;
    setSending(true);
    setError(null);
    try {
      await api('POST', '/api/inbox', { text: t });
      setText('');
    } catch (e) {
      setError(e instanceof ApiError && e.code !== 'network' ? e.message : "Couldn't reach Gameplan. Your text is still here.");
    } finally {
      setSending(false);
      field.current?.focus();
    }
  };

  const open = (path?: string) => {
    void native.openMain(path);
    void native.hidePopover();
  };

  /** ↑↓ walk the field and every row; Esc hides the popover. Enter on a row is the button's own click. */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      void native.hidePopover();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const stops = [field.current, ...Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.gp-mb__row') ?? [])].filter(
      (x): x is HTMLInputElement | HTMLButtonElement => !!x,
    );
    const at = stops.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? Math.min(at + 1, stops.length - 1) : Math.max(at - 1, 0);
    e.preventDefault();
    stops[next]?.focus();
  };

  const h = home.data;
  const plan = (h?.plan ?? []).slice(0, MAX_PLAN);
  const review = h?.needsReview.length ?? 0;

  return (
    <div className="gp-mb" ref={root} onKeyDown={onKeyDown}>
      <div className="gp-mb__capture">
        <input
          ref={field}
          className="gp-mb__field"
          placeholder="Capture to Inbox…"
          aria-label="Capture to Inbox"
          value={text}
          dir="auto"
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void capture();
            }
          }}
        />
        {error && (
          <p className="gp-mb__error" role="alert">
            {error}
          </p>
        )}
      </div>

      <section className="gp-mb__section" aria-label="My plan">
        <h2 className="gp-mb__heading">My plan</h2>
        {h && plan.length === 0 && <p className="gp-mb__empty">No plan for today</p>}
        {plan.map((p) => (
          <button key={p.task.id} type="button" className="gp-mb__row" onClick={() => open(paths.task(p.task.project, p.task.id))}>
            <span className="gp-mb__title" dir="auto">
              {p.task.title}
            </span>
            {p.when && <span className="gp-mb__when">{p.when}</span>}
          </button>
        ))}
      </section>

      <div className="gp-mb__sep" role="separator" />
      <button type="button" className="gp-mb__row" onClick={() => open(paths.home)}>
        <span className="gp-mb__title">Needs review</span>
        {review > 0 && <span className="gp-mb__count num">{review}</span>}
      </button>

      <div className="gp-mb__sep" role="separator" />
      <button type="button" className="gp-mb__row" onClick={() => open()}>
        <span className="gp-mb__title">Open Gameplan</span>
      </button>
      <button type="button" className="gp-mb__row" onClick={() => open(paths.settings)}>
        <span className="gp-mb__title">Settings…</span>
      </button>
      <button type="button" className="gp-mb__row" onClick={() => void native.quit()}>
        <span className="gp-mb__title">Quit</span>
      </button>
    </div>
  );
}
