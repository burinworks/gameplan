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
