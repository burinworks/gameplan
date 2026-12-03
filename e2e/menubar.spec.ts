import { mkdirSync } from 'node:fs';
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

mkdirSync('test-results/screens', { recursive: true });

test('the menu bar page captures to the Inbox in a plain browser (bridge calls are no-ops)', async ({ page, engine }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${engine.baseURL}/menubar`);
  const field = page.getByPlaceholder('Capture to Inbox…');
  await expect(field).toBeFocused();
  await expect(page.getByRole('button', { name: 'Open Gameplan' })).toBeVisible();
  const scheme = (await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)) ? 'dark' : 'light';
  await field.fill('From e2e');
  await expect(page.getByRole('button', { name: /Add/ })).toBeVisible();
  await page.locator('.gp-mb').screenshot({ path: `test-results/screens/menubar-${scheme}.png` });
  await field.press('Enter');
  await expect(field).toHaveValue('');
  await page.getByRole('button', { name: 'Open Gameplan' }).click();
  await page.goto(`${engine.baseURL}/inbox`);
  await expect(page.getByText('From e2e').first()).toBeVisible();
  expect(errors).toEqual([]);
});
