import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { useHome, useSettings } from '../../api/hooks';
import { paths } from '../../app/routes';
import { useCaptureField } from '../../lib/useCaptureField';
import { native, onShellEvent } from '../../shell/native';
import { useAppIcon } from '../../shell/appIcon';
import { useDockBadge } from '../../shell/useDockBadge';
import { useNotices } from '../../shell/useNotices';
import { applyTheme, themeFrom, windowOpacity } from '../../theme';
import { CaptureInput } from '../../ui/CaptureInput';
import '../../ui/primitives.css';
import './menubar.css';

const MAX_PLAN = 3;

export function MenuBar() {
  const home = useHome();
  const field = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const cap = useCaptureField({ toastErrors: false });
  useDockBadge();
  useAppIcon();
  useNotices();
  const s = useSettings().data;

  useEffect(() => {
    if (!s) return;
    const t = themeFrom(s);
    applyTheme(t);
    void native.setWindowOpacity(windowOpacity(t), t.appearance);
  }, [s?.appearance, s?.accent, s?.reduce_motion, s?.window_opacity]);

  useEffect(() => {
    field.current?.focus();
    const onFocus = () => field.current?.focus();
    window.addEventListener('focus', onFocus);
    const stopCapture = onShellEvent('gp://capture', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      stopCapture();
    };
  }, []);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => void native.fitPopover(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const capture = () => cap.submit().finally(() => field.current?.focus());

  const open = (path?: string) => {
    void native.openMain(path);
    void native.hidePopover();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      void native.hidePopover();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    if (e.target === field.current && cap.text.includes('\n')) return;
    const stops = [field.current, ...Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.gp-mb__row') ?? [])].filter(
      (x): x is HTMLTextAreaElement | HTMLButtonElement => !!x,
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
        <CaptureInput
          inputRef={field}
          label="Capture to Inbox"
          placeholder="Capture to Inbox…"
          icon="inbox"
          submitHint="Add"
          value={cap.text}
          autoFocus
          onChange={cap.setText}
          onSubmit={() => void capture()}
        />
        {cap.error && (
          <p className="gp-mb__error" role="alert">
            {cap.error}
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
      <button type="button" className="gp-mb__row" onClick={() => open(paths.settings())}>
        <span className="gp-mb__title">Settings…</span>
      </button>
      <button type="button" className="gp-mb__row" onClick={() => void native.quit()}>
        <span className="gp-mb__title">Quit</span>
      </button>
    </div>
  );
}
