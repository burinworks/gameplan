export type Step =
  | { to: string }
  | { click: string; times?: number; gap?: number }
  | { type: string; text: string; cps?: number }
  | { press: string; key: string }
  | { wait: number }
  | { run: () => void };

export interface PlayOptions {
  layer?: HTMLElement;
  moveMs?: number;
  findMs?: number;
  onPress?: () => void;
  onKey?: () => void;
}

const MOVE_MS = 600;
const PRESS_MS = 120;
const FIND_MS = 4000;
const ARROW =
  '<svg viewBox="0 0 22 26" width="22" height="26" aria-hidden="true"><path d="M2 2l17 11.5-7.6 1.4L7.6 23z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';

class Stopped extends Error {}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Stopped());
    const onAbort = () => {
      clearTimeout(t);
      reject(new Stopped());
    };
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export function findTarget(root: HTMLElement, selector: string): HTMLElement | null {
  const [css, text] = selector.split(' >> ');
  const all = [...root.querySelectorAll<HTMLElement>(css!.trim())];
  const want = text?.trim();
  return all.find((el) => (want === undefined || el.textContent?.trim() === want) && !(el as HTMLButtonElement).disabled) ?? null;
}

async function waitFor(root: HTMLElement, selector: string, signal: AbortSignal, ms: number): Promise<HTMLElement> {
  const until = Date.now() + ms;
  for (;;) {
    const el = findTarget(root, selector);
    if (el) return el;
    if (Date.now() > until) throw new Stopped(`no target for ${selector}`);
    await sleep(40, signal);
  }
}

function setValue(el: HTMLElement, value: string): void {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value);
  else (el as HTMLInputElement).value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function fire(el: HTMLElement, type: string): void {
  const Ctor = type.startsWith('pointer') && typeof PointerEvent !== 'undefined' ? PointerEvent : MouseEvent;
  el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, button: 0 }));
}

function clickOn(el: HTMLElement): void {
  for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) fire(el, t);
  el.click();
}

export async function play(steps: Step[], root: HTMLElement, signal: AbortSignal, opts: PlayOptions = {}): Promise<boolean> {
  const layer = opts.layer ?? root;
  const moveMs = opts.moveMs ?? MOVE_MS;
  const findMs = opts.findMs ?? FIND_MS;
  const arrow = document.createElement('span');
  arrow.className = 'intro-cursor';
  arrow.innerHTML = ARROW;
  let placed = false;

  const moveTo = async (el: HTMLElement): Promise<void> => {
    const a = el.getBoundingClientRect();
    const b = layer.getBoundingClientRect();
    const x = a.left - b.left + a.width / 2 - 4;
    const y = a.top - b.top + a.height / 2 - 3;
    if (!placed) {
      placed = true;
      arrow.style.transform = `translate(${x + 120}px, ${y + 160}px)`;
      layer.appendChild(arrow);
      void arrow.offsetWidth;
    }
    arrow.dataset.on = 'true';
    arrow.style.transform = `translate(${x}px, ${y}px)`;
    await sleep(moveMs, signal);
  };

  const pressOn = async (el: HTMLElement): Promise<void> => {
    arrow.dataset.press = 'true';
    await sleep(PRESS_MS, signal);
    delete arrow.dataset.press;
    opts.onPress?.();
    clickOn(el);
  };

  try {
    for (const step of steps) {
      if (signal.aborted) throw new Stopped();
      if ('wait' in step) await sleep(step.wait, signal);
      else if ('run' in step) step.run();
      else if ('to' in step) await moveTo(await waitFor(root, step.to, signal, findMs));
      else if ('click' in step) {
        await moveTo(await waitFor(root, step.click, signal, findMs));
        for (let i = 0; i < (step.times ?? 1); i++) {
          await pressOn(await waitFor(root, step.click, signal, findMs));
          if (i + 1 < (step.times ?? 1)) await sleep(step.gap ?? 90, signal);
        }
        await sleep(PRESS_MS, signal);
      } else if ('type' in step) {
        const el = await waitFor(root, step.type, signal, findMs);
        const gap = 1000 / (step.cps ?? 14);
        for (let i = 1; i <= step.text.length; i++) {
          setValue(el, step.text.slice(0, i));
          opts.onKey?.();
          if (i < step.text.length) await sleep(gap, signal);
        }
      } else if ('press' in step) {
        const el = await waitFor(root, step.press, signal, findMs);
        el.dispatchEvent(new KeyboardEvent('keydown', { key: step.key, bubbles: true, cancelable: true }));
      }
    }
    return true;
  } catch (e) {
    if (e instanceof Stopped) return false;
    throw e;
  } finally {
    delete arrow.dataset.on;
    if (signal.aborted) arrow.remove();
    else setTimeout(() => arrow.remove(), 200);
  }
}
