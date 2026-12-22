import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useOnboarding, useSettings, type Onboarding } from '../../api/hooks';
import type { PublicSettings } from '../../api/types';
import { asWeekStart } from '../../../../src/clock';
import { applyTheme } from '../../theme';
import { Button } from '../../ui';
import '../../ui/primitives.css';
import '../../app/app.css';
import { DEFAULT_CHOICES, finishIntro, type IntroChoices } from './finish';
import './intro.css';
import { SCENES } from './scenes';
import { introSound } from './sound';

export interface SceneCtx {
  active: boolean;
  reduced: boolean;
  signal: AbortSignal;
  choices: IntroChoices;
  setChoices(p: Partial<IntroChoices>): void;
  onboarding: Onboarding | undefined;
}

export interface Scene {
  id: string;
  headline: string | null;
  render(ctx: SceneCtx): ReactNode;
}

const FADE_MS = 220;
const FADE_REDUCED_MS = 150;
const HANDOFF_MS = 500;

const STAGE = { w: 1280, h: 760, top: 170, bottom: 220, side: 60 };

function prefersReduced(): boolean {
  return typeof window.matchMedia === 'function' && !!window.matchMedia('(prefers-reduced-motion: reduce)')?.matches;
}

function systemZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_CHOICES.time_zone;
  } catch {
    return DEFAULT_CHOICES.time_zone;
  }
}

export function choicesFrom(s: Partial<PublicSettings> | undefined, firstRun: boolean, picked: Partial<IntroChoices>): IntroChoices {
  return {
    accent: s?.accent ?? DEFAULT_CHOICES.accent,
    appearance: (s?.appearance as IntroChoices['appearance'] | undefined) ?? DEFAULT_CHOICES.appearance,
    open_at_login: s?.open_at_login ?? DEFAULT_CHOICES.open_at_login,
    menu_bar_icon: s?.menu_bar_icon ?? DEFAULT_CHOICES.menu_bar_icon,
    time_zone: firstRun ? systemZone() : (s?.time_zone ?? systemZone()),
    week_start: asWeekStart(s?.week_start),
    ...picked,
  };
}

function inControl(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el?.closest?.('input,textarea,select,pre,[contenteditable="true"],[role="menu"],[role="dialog"],[role="listbox"],[role="radiogroup"]');
}

export function Intro({ scenes = SCENES }: { scenes?: Scene[] }) {
  const onboarding = useOnboarding();
  const settings = useSettings();
  const [at, setAt] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const [picked, setPicked] = useState<Partial<IntroChoices>>({});
  const [systemReduced] = useState(prefersReduced);
  const motion = settings.data?.reduce_motion;
  const reduced = motion === 'on' ? true : motion === 'off' ? false : systemReduced;
  const root = useRef<HTMLDivElement>(null);
  const done = useRef(false);
  const [muted, setMuted] = useState(() => introSound.muted());
  const opened = useRef(false);

  const firstRun = onboarding.data?.showIntro !== false;
  const choices = useMemo(() => choicesFrom(settings.data, firstRun, picked), [settings.data, firstRun, picked]);
  const setChoices = useCallback((p: Partial<IntroChoices>) => setPicked((cur) => ({ ...cur, ...p })), []);

  useLayoutEffect(() => {
    applyTheme({ appearance: choices.appearance, accent: choices.accent, reduce_motion: (motion as 'system' | 'on' | 'off' | undefined) ?? 'system' });
  }, [choices.appearance, choices.accent, motion]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const fit = () => {
      const w = el.clientWidth || window.innerWidth;
      const h = el.clientHeight || window.innerHeight;
      const scale = Math.max(0.3, Math.min(1, (h - STAGE.top - STAGE.bottom) / STAGE.h, (w - STAGE.side * 2) / STAGE.w));
      el.style.setProperty('--story-scale', String(Math.round(scale * 1000) / 1000));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const controllers = useRef(new Map<number, AbortController>());
  const signalFor = (i: number, live: boolean): AbortSignal => {
    let c = controllers.current.get(i);
    if (!c || (live && c.signal.aborted)) {
      c = new AbortController();
      if (!live) c.abort();
      controllers.current.set(i, c);
    }
    return c.signal;
  };

  const go = useCallback(
    (next: number) => {
      setAt((cur) => {
        const to = Math.max(0, Math.min(scenes.length - 1, next));
        if (to === cur) return cur;
        controllers.current.get(cur)?.abort();
        setLeaving(cur);
        return to;
      });
    },
    [scenes.length],
  );

  useEffect(() => {
    if (leaving === null) return;
    const t = setTimeout(() => setLeaving(null), reduced ? FADE_REDUCED_MS : FADE_MS);
    return () => clearTimeout(t);
  }, [leaving, reduced]);

  useEffect(() => {
    const map = controllers.current;
    return () => {
      for (const c of map.values()) c.abort();
      map.clear();
    };
  }, []);

  useEffect(() => {
    introSound.cue(!opened.current ? 'swell' : at === scenes.length - 1 ? 'finale' : 'whoosh');
    opened.current = true;
  }, [at, scenes.length]);

  useEffect(() => () => introSound.close(), []);

  const toggleSound = useCallback(() => {
    setMuted((cur) => {
      introSound.setMuted(!cur);
      return !cur;
    });
  }, []);

  const qc = useQueryClient();
  const latest = useRef(picked);
  latest.current = picked;

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    for (const c of controllers.current.values()) c.abort();
    setEnding(true);
    const wait = new Promise<void>((r) => setTimeout(r, reduced ? FADE_REDUCED_MS : HANDOFF_MS));
    const known = Promise.all([
      qc.ensureQueryData<Onboarding>({ queryKey: ['onboarding'], queryFn: () => api<Onboarding>('GET', '/api/onboarding') }).catch(() => undefined),
      qc.ensureQueryData<PublicSettings>({ queryKey: ['settings'], queryFn: () => api<PublicSettings>('GET', '/api/settings') }).catch(() => undefined),
    ]);
    void Promise.all([known, wait]).then(([[ob, st]]) => {
      const first = ob?.showIntro !== false;
      const body = st ? choicesFrom(st, first, latest.current) : { ...latest.current };
      return finishIntro(body, ob?.demoSlug ?? null, { firstRun: first });
    });
  }, [reduced, qc]);

  const last = at === scenes.length - 1;
  const next = useCallback(() => (last ? finish() : go(at + 1)), [last, finish, go, at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        finish();
        return;
      }
      if (inControl(e.target)) return;
      if (e.key === 'Enter' || e.key === 'ArrowRight') {
        if (e.key === 'Enter' && (e.target as HTMLElement | null)?.closest?.('button,a')) return;
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        go(at - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, next, go, at]);

  const scene = scenes[at]!;
  return (
    <div ref={root} className="intro" data-ending={ending || undefined} data-reduced={reduced || undefined}>
      <div className="intro-mesh" aria-hidden="true" />
      <Button variant="icon" icon={muted ? 'volumeOff' : 'volume'} label={muted ? 'Unmute' : 'Mute'} className="intro-sound" onClick={toggleSound} />
      <Button variant="quiet" label="Skip" className="intro-skip" onClick={finish} />
      {scene.headline && (
        <h1 key={scene.id} className="intro-h1">
          {scene.headline}
        </h1>
      )}
      {scenes.map((sc, i) =>
        i === at || i === leaving ? (
          <section key={sc.id} className="intro-scene" data-state={i === at ? 'open' : 'closing'} aria-label={sc.headline ?? 'Gameplan'} aria-hidden={i !== at || undefined} inert={i !== at || undefined}>
            {sc.render({ active: i === at, reduced, signal: signalFor(i, i === at), choices, setChoices, onboarding: onboarding.data })}
          </section>
        ) : null,
      )}
      <div className="intro-ctl">
        {at > 0 ? <Button variant="secondary" label="Back" onClick={() => go(at - 1)} /> : <span />}
        <div className="intro-dots" role="group" aria-label="Steps">
          {scenes.map((sc, i) => (
            <button key={sc.id} type="button" className="intro-dot" aria-label={`Step ${i + 1}`} aria-current={i === at ? 'step' : undefined} onClick={() => go(i)} />
          ))}
        </div>
        <Button variant="primary" label={last ? 'Start' : 'Continue'} onClick={next} />
      </div>
    </div>
  );
}
