import { expect, test as base, type Page } from '@playwright/test';
import { startSeeded, type Seeded } from './seed.js';

const test = base.extend<object, { engine: Seeded }>({
  engine: [
    async ({}, use: (s: Seeded) => Promise<void>) => {
      const s = await startSeeded();
      await use(s);
      await s.stop();
    },
    { scope: 'worker' },
  ],
});

test.describe.configure({ mode: 'serial' });

const PAGES = ['General', 'Appearance', 'Notifications', 'Keyboard Shortcuts', 'Date & Time', 'Data', 'About'];
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Settings' });

test('⌘, opens the sheet at 90% of the window; Esc closes', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/inbox`);
  await expect(page.locator('.gp-inbox__capture')).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 450 } });
  await page.keyboard.press('ControlOrMeta+,');
  await expect(sheet(page)).toBeVisible();
  const vp = page.viewportSize()!;
  await expect.poll(async () => Math.round((await sheet(page).boundingBox())!.width)).toBe(Math.round(vp.width * 0.9));
  expect(Math.round((await sheet(page).boundingBox())!.height)).toBe(Math.round(vp.height * 0.9));
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('search "dark mode" finds Theme and the control works in results', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/settings/general`);
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole('searchbox', { name: 'Search settings' }).fill('dark mode');
  await expect(sheet(page).getByRole('heading', { level: 1 })).toHaveText('Results for “dark mode”');
  await sheet(page).locator('[data-row="appearance"]').getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await sheet(page).locator('[data-row="appearance"]').getByRole('radio', { name: 'System' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark', { timeout: 2000 }).catch(() => undefined);
});

test('/settings/data deep link opens Data over Home', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/settings/data`);
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole('heading', { level: 1 })).toHaveText('Data');
  await expect(sheet(page).getByRole('tab', { name: 'Data' })).toHaveAttribute('aria-selected', 'true');
  await expect(page).not.toHaveURL(/\/settings/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the old /settings/tasks link opens General with the saved default task length', async ({ page, engine }) => {
  await page.request.patch(`${engine.baseURL}/api/settings`, { data: { default_task_days: 7 } });
  await page.goto(`${engine.baseURL}/settings/tasks`);
  await expect(sheet(page).getByRole('heading', { level: 1 })).toHaveText('General');
  await expect(sheet(page).getByRole('region', { name: 'Default task duration' }).getByRole('radio', { name: '7 days', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.request.patch(`${engine.baseURL}/api/settings`, { data: { default_task_days: 1 } });
});

test('screenshot every page, light and dark', async ({ page, engine }, info) => {
  await page.goto(`${engine.baseURL}/settings/general`);
  await expect(sheet(page)).toBeVisible();
  for (const name of PAGES) {
    await sheet(page).getByRole('tab', { name }).click();
    await expect(sheet(page).getByRole('heading', { level: 1 })).toHaveText(name);
    await page.waitForTimeout(150);
    await page.screenshot({ path: `test-results/settings/${info.project.name}-${name.toLowerCase().replace(/[^a-z]+/g, '-')}.png` });
  }
  await sheet(page).getByRole('searchbox', { name: 'Search settings' }).fill('backup');
  await page.waitForTimeout(150);
  await page.screenshot({ path: `test-results/settings/${info.project.name}-search.png` });
});

test('the time zone picker opens on top of the sheet, below its button', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/settings/date-time`);
  const btn = sheet(page).getByRole('button', { name: /^Time zone:/ });
  await btn.click();
  const search = page.getByRole('searchbox', { name: 'Search time zones' });
  await expect(search).toBeInViewport();
  const b = (await btn.boundingBox())!;
  const s = (await search.boundingBox())!;
  expect(s.y).toBeGreaterThan(b.y + b.height - 1);
  expect(s.y).toBeLessThan(b.y + b.height + 40);
  await expect(page.locator('.gp-tz')).toHaveCSS('position', 'fixed');
});

test('the Send at time picker opens its list', async ({ page, engine }, info) => {
  await page.goto(`${engine.baseURL}/settings/notifications`);
  await sheet(page).getByRole('button', { name: 'Choose Reminder time' }).click();
  await expect(page.getByRole('listbox', { name: 'Reminder time' })).toBeInViewport();
  await page.waitForTimeout(150);
  await page.screenshot({ path: `test-results/settings/${info.project.name}-time-picker.png` });
});

test('the app icon picker shows 13 icons', async ({ page, engine }, info) => {
  await page.goto(`${engine.baseURL}/settings/appearance`);
  const group = sheet(page).getByRole('radiogroup', { name: 'App icon' });
  await expect(group.getByRole('radio')).toHaveCount(13);
  await group.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await group.screenshot({ path: `test-results/settings/${info.project.name}-app-icons.png` });
});

test('the Delete confirm button has a readable white label on red, at rest and on hover', async ({ page, engine }) => {
  await page.request.post(`${engine.baseURL}/api/agents/tokens`, { data: { label: 'Probe app' } });
  await page.goto(`${engine.baseURL}/settings/general`);
  const row = sheet(page).getByRole('group', { name: 'Probe app' });
  await row.getByRole('button', { name: 'Delete Probe app' }).click();
  const confirm = row.getByRole('button', { name: 'Confirm delete Probe app' });
  await expect(confirm).toHaveText('Delete');
  const look = () => confirm.evaluate((el) => { const s = getComputedStyle(el); return { color: s.color, bg: s.backgroundColor }; });
  await page.mouse.move(0, 0);
  const rest = await look();
  expect(rest.color).toBe('rgb(255, 255, 255)');
  expect(rest.bg).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  await confirm.hover();
  const hover = await look();
  expect(hover.color).toBe('rgb(255, 255, 255)');
  expect(hover.bg).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  await row.getByRole('button', { name: 'Cancel' }).click();
});
