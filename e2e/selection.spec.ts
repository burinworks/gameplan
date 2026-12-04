import { expect, test as base } from '@playwright/test';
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

const selected = (page: import('@playwright/test').Page) => page.evaluate(() => getSelection()?.toString() ?? '');

test('labels are not selectable', async ({ page, engine }) => {
  await page.goto(engine.baseURL);
  const label = page.locator('.gp-sidebar').getByText('Home', { exact: true });
  expect(await label.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none');
  await label.dblclick();
  expect(await selected(page)).toBe('');
  await page.locator('.home__date').click();
  await page.keyboard.press('ControlOrMeta+a');
  expect(await selected(page)).toBe('');
});

test('fields and gp-selectable stay selectable', async ({ page, engine }) => {
  await page.goto(engine.baseURL);
  const field = page.getByPlaceholder('Capture to Inbox…').first();
  expect(await field.evaluate((el) => getComputedStyle(el).userSelect)).not.toBe('none');
  await field.fill('pick me');
  await field.press('ControlOrMeta+a');
  expect(await field.evaluate((el: HTMLInputElement) => el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0))).toBe('pick me');
  await page.goto(`${engine.baseURL}/settings`);
  const code = page.locator('.gp-set__code').first();
  expect(await code.evaluate((el) => getComputedStyle(el).userSelect)).toBe('text');
});

test('images and links cannot be dragged out', async ({ page, engine }) => {
  await page.goto(engine.baseURL);
  const link = page.locator('.gp-sidebar a').first();
  expect(await link.evaluate((el) => getComputedStyle(el).getPropertyValue('-webkit-user-drag'))).toBe('none');
});

test('menus and popovers stay inside the window', async ({ page, engine }) => {
  await page.setViewportSize({ width: 1080, height: 680 });
  await page.goto(`${engine.baseURL}/p/${engine.ids.projectSlug}/timeline`);
  await page.locator('.gp-sidebar').getByRole('button', { name: /menu$/ }).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(8);
  expect(box.x + box.width).toBeLessThanOrEqual(1080 - 8);
  await expect(menu.getByRole('menuitem', { name: 'Settings' })).toBeInViewport({ ratio: 1 });
});

test('an open menu follows its button when the window is resized', async ({ page, engine }) => {
  await page.setViewportSize({ width: 1080, height: 680 });
  await page.goto(`${engine.baseURL}/p/${engine.ids.projectSlug}/timeline`);
  const btn = page.locator('.gp-sidebar').getByRole('button', { name: /menu$/ });
  await btn.click();
  const menu = page.getByRole('menu');
  for (const w of [1300, 1600, 1200]) {
    await page.setViewportSize({ width: w, height: 680 });
    await expect(async () => {
      const b = (await btn.boundingBox())!;
      const m = (await menu.boundingBox())!;
      expect(m.y).toBeGreaterThanOrEqual(b.y + b.height);
      expect(m.y).toBeLessThan(b.y + b.height + 12);
      expect(m.x).toBeLessThanOrEqual(b.x + b.width);
      expect(m.x + m.width).toBeGreaterThanOrEqual(b.x);
      expect(m.x).toBeGreaterThanOrEqual(8);
    }).toPass({ timeout: 2000 });
  }
});
