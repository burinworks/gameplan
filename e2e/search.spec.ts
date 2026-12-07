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

test.describe.configure({ mode: 'serial' });

test('top bar search to timeline', async ({ page, engine }) => {
  await page.goto(engine.baseURL);
  await page.getByRole('toolbar').getByRole('button', { name: 'Search' }).click();
  const field = page.getByRole('combobox', { name: 'Search' });
  await field.fill('draft');
  await expect(page.getByRole('option', { name: /Draft the summary/ })).toBeVisible();
  await field.press('ControlOrMeta+Enter');
  await expect(page).toHaveURL(/\/search\?q=draft$/);
  await expect(page.getByRole('heading', { name: /“draft”/ })).toBeVisible();

  await page.getByRole('button', { name: 'Status' }).click();
  await page.getByRole('checkbox', { name: 'Open' }).check();
  await expect(page).toHaveURL(/status=open/);
  await expect(page.getByText('Status Open')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.getByTestId('result-row').filter({ hasText: 'Draft the summary' }).click();
  await expect(page.getByRole('region', { name: 'Task' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`task=${engine.ids.p1Task}&task_in=${engine.ids.projectSlug}`));

  await page.getByRole('button', { name: 'Open in timeline' }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${engine.ids.projectSlug}/timeline\\?task=${engine.ids.p1Task}$`));
  await expect(page.locator(`[data-bar="${engine.ids.p1Task}"]`)).toBeInViewport();
});

test('top bar capture and undo', async ({ page, engine }) => {
  await page.goto(engine.baseURL);
  const capture = page.getByRole('toolbar').getByRole('textbox', { name: 'Capture to Inbox' });
  await capture.fill('From e2e');
  await capture.press('Enter');
  await expect(page.getByRole('toolbar').getByText('Added to Inbox')).toBeVisible();
  await page.getByRole('link', { name: /^Inbox/ }).click();
  await expect(page.locator('.gp-inbox__body', { hasText: 'From e2e' })).toBeVisible();

  await capture.fill('Second from e2e');
  await capture.press('Enter');
  await expect(page.locator('.gp-inbox__body', { hasText: 'Second from e2e' })).toBeVisible();
  await page.getByRole('toolbar').getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('toolbar').getByText('Removed')).toBeVisible();
  await expect(page.locator('.gp-inbox__body', { hasText: 'Second from e2e' })).toHaveCount(0);
  await expect(page.locator('.gp-inbox__body', { hasText: 'From e2e' })).toHaveCount(1);
});

test('the window can be dragged by the top bar spacer', async ({ page, engine }) => {
  await page.goto(engine.baseURL);
  await expect(page.locator('.gp-topbar__spacer')).toHaveAttribute('data-tauri-drag-region', 'true');
});

test('the quick search panel sits on the page card’s top edge', async ({ page, engine }) => {
  await page.addInitScript(() => localStorage.setItem('gp.recentSearches', JSON.stringify(['draft'])));
  await page.goto(`${engine.baseURL}/inbox`);
  await page.getByRole('toolbar').getByRole('button', { name: 'Search' }).click();
  const pop = page.locator('.gp-qs__pop');
  await expect(pop).toBeVisible();
  const [popTop, barBottom] = await page.evaluate(() => [
    document.querySelector('.gp-qs__pop')!.getBoundingClientRect().top,
    document.querySelector('.gp-topbar')!.getBoundingClientRect().bottom,
  ]);
  expect(popTop).toBeCloseTo(barBottom!, 0);
});
