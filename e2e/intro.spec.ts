import { expect, test, type Page } from '@playwright/test';
import { freshEngine, type Fresh } from './seed.js';

let engine: Fresh;

test.beforeEach(async () => {
  engine = await freshEngine();
});
test.afterEach(async () => {
  await engine.stop();
});

const get = async <T>(path: string): Promise<T> => (await (await fetch(`${engine.baseURL}${path}`)).json()) as T;
const accent = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--gp-accent').trim());
const headline = (page: Page) => page.locator('.intro-h1');
const opened = async (page: Page) => {
  await page.goto(`${engine.baseURL}/intro`);
  await expect(page.locator('.intro-logo__name')).toBeVisible();
};

test('first run: the browser opens on the intro, Start lands on the demo timeline', async ({ page }) => {
  await page.goto(`${engine.baseURL}/`);
  await expect(page).toHaveURL(/\/intro$/);
  await expect(page.locator('.intro-logo__name')).toHaveText('Gameplan');
  await expect(page.getByRole('button', { name: 'Back' })).toHaveCount(0);
  const heads = ['Create a project', 'Set a milestone', 'Fill it with tasks', 'Catch ideas from anywhere', 'Let your AI keep the plan', 'Make it yours', "You're set"];
  for (const h of heads) {
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(headline(page)).toHaveText(h);
  }
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/\/p\/launch-a-podcast\/timeline$/);
  await expect(page.getByRole('region', { name: 'Project' }).getByRole('button', { name: 'Launch a podcast' })).toBeVisible();
  const s = await get<{ onboarded_at: string | null }>('/api/settings');
  expect(s.onboarded_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  await page.goto(`${engine.baseURL}/`);
  await expect(page.getByRole('region', { name: 'Get started' })).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`^${engine.baseURL}/$`));
});

test('the story plays on the real app: a project, a milestone, four tasks', async ({ page }) => {
  test.setTimeout(120_000);
  await opened(page);
  await page.getByRole('button', { name: 'Step 2' }).click();
  const stage = page.locator('.intro-scene[data-state="open"] .intro-stage');
  await expect(stage.getByText('No tasks yet')).toBeVisible({ timeout: 15_000 });
  await expect(stage.locator('.pj-title__text')).toHaveText('Launch a podcast');
  await page.getByRole('button', { name: 'Step 3' }).click();
  await expect(stage.locator('.gp-milestone__name')).toHaveText('Record the pilot', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Step 4' }).click();
  await expect(stage.locator('.tl-rowtitle', { hasText: 'Edit and publish' })).toBeVisible({ timeout: 30_000 });
  await expect(stage.locator('.tl-rowtitle')).toHaveCount(4);
  await page.getByRole('button', { name: 'Step 5' }).click();
  await expect(stage.locator('.gp-nav', { hasText: 'Inbox' })).toContainText('1', { timeout: 15_000 });
  expect((await get<unknown[]>('/api/projects')).length).toBe(1);
  expect((await get<{ count: number }>('/api/inbox')).count).toBe(2);
});

test('skip: Esc on scene 3 lands on the demo with default settings', async ({ page }) => {
  await opened(page);
  await page.getByRole('button', { name: 'Step 3' }).click();
  await expect(headline(page)).toHaveText('Set a milestone');
  const t0 = Date.now();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/p\/launch-a-podcast\/timeline$/);
  expect(Date.now() - t0).toBeLessThan(2500);
  await expect.poll(() => accent(page)).toBe('#2F6BF0');
  expect((await get<{ accent: string }>('/api/settings')).accent).toBe('#2F6BF0');
});

test('accent: the colour picked in the intro is the colour the app opens in', async ({ page }) => {
  await opened(page);
  await page.getByRole('button', { name: 'Step 7' }).click();
  await page.getByRole('radio', { name: 'Green' }).click();
  await expect.poll(() => accent(page)).toBe('#2E9E58');
  await page.getByRole('button', { name: 'Step 8' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/\/p\/launch-a-podcast\/timeline$/);
  await expect.poll(() => accent(page)).toBe('#2E9E58');
});

test('quit mid-intro: the next launch shows the intro again with one demo project', async ({ page }) => {
  await opened(page);
  await page.getByRole('button', { name: 'Step 4' }).click();
  await expect(headline(page)).toHaveText('Fill it with tasks');
  await engine.restart();
  expect((await get<{ showIntro: boolean }>('/api/onboarding')).showIntro).toBe(true);
  expect((await get<unknown[]>('/api/projects')).length).toBe(1);
});

test('reduce motion: scenes show their end state with no cursor', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await opened(page);
  await page.getByRole('button', { name: 'Step 2' }).click();
  await expect(page.locator('.intro-scene[data-state="open"] .intro-stage').getByText('No tasks yet')).toBeVisible();
  await expect(page.locator('.intro-cursor')).toHaveCount(0);
  await page.getByRole('button', { name: 'Step 4' }).click();
  await expect(page.locator('.intro-scene[data-state="open"] .intro-stage .tl-rowtitle')).toHaveCount(4);
  await expect(page.locator('.intro-cursor')).toHaveCount(0);
});

test('Esc straight after launch still lands on the demo', async ({ page }) => {
  await page.goto(`${engine.baseURL}/intro`);
  await page.locator('.intro').waitFor();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/p\/launch-a-podcast\/timeline$/);
});

test('remove the demo from its project menu, add it back from Settings', async ({ page }) => {
  await opened(page);
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/p\/launch-a-podcast\/timeline$/);
  await page.locator('.pj-title').click();
  await page.getByRole('menuitem', { name: 'Remove demo project' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove demo' }).click();
  await expect(page).toHaveURL(new RegExp(`^${engine.baseURL}/$`));
  expect((await get<unknown[]>('/api/projects')).length).toBe(0);
  expect((await get<{ count: number }>('/api/inbox')).count).toBe(0);
  await page.goto(`${engine.baseURL}/settings/general`);
  await page.locator('[data-row="add_demo"]').getByRole('button', { name: 'Add demo' }).click();
  await expect(page.locator('[data-row="add_demo"]')).toHaveCount(0);
  expect((await get<{ demo: boolean }[]>('/api/projects'))[0]!.demo).toBe(true);
});
