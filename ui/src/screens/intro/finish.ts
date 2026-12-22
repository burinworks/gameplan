import { api, ApiError } from '../../api/client';
import { isTauri, native } from '../../shell/native';
import type { WeekStart } from '../../../../src/clock';

export const PENDING_KEY = 'gp.intro.pending';

export interface IntroChoices {
  accent: string;
  appearance: 'system' | 'light' | 'dark';
  open_at_login: boolean;
  menu_bar_icon: boolean;
  time_zone: string;
  week_start: WeekStart;
}

export const DEFAULT_CHOICES: IntroChoices = {
  accent: '#2F6BF0',
  appearance: 'system',
  open_at_login: true,
  menu_bar_icon: true,
  time_zone: 'UTC',
  week_start: 'mon',
};

export const landingPath = (demoSlug: string | null): string => (demoSlug ? `/p/${encodeURIComponent(demoSlug)}/timeline` : '/');

export const nav = { leave: (path: string): void => window.location.assign(path) };

function store(body: unknown): void {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(body));
  } catch {
  }
}

export async function finishIntro(choices: Partial<IntroChoices>, demoSlug: string | null, opts: { firstRun?: boolean } = {}): Promise<void> {
  const body = { ...choices, ...(opts.firstRun === false ? {} : { onboarded_at: new Date().toISOString() }) };
  try {
    await api('PATCH', '/api/settings', body);
  } catch {
    store(body);
  }
  if (choices.open_at_login !== undefined) await native.setLoginItem(choices.open_at_login);
  if (choices.menu_bar_icon !== undefined) await native.setMenuBarIcon(choices.menu_bar_icon);
  await native.finishIntro(landingPath(demoSlug));
  if (!isTauri()) nav.leave(landingPath(demoSlug));
}

export async function flushIntroPending(): Promise<void> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PENDING_KEY);
  } catch {
    return;
  }
  if (!raw) return;
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    localStorage.removeItem(PENDING_KEY);
    return;
  }
  try {
    await api('PATCH', '/api/settings', body);
    localStorage.removeItem(PENDING_KEY);
  } catch (e) {
    if (e instanceof ApiError && e.code !== 'network' && e.status < 500) localStorage.removeItem(PENDING_KEY);
  }
}
