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

test('multiline capture → peek → task', async ({ page, engine }) => {
  await page.request.post(`${engine.baseURL}/api/inbox`, { data: { text: 'Older item' } });
  await page.goto(`${engine.baseURL}/inbox`);
  const capture = page.locator('.gp-inbox__capture');
  const box = capture.getByRole('textbox', { name: 'Capture' });
  await expect(capture.getByText('New line')).toBeVisible();
  await box.fill('Trip plan');
  const rowTop = async () => (await page.locator('.gp-inbox__row').first().boundingBox())!.y;
  const before = await rowTop();
  for (const l of ['book hotel', 'car', 'camera', 'trains']) {
    await box.press('Shift+Enter');
    await box.pressSequentially(l);
  }
  expect(await rowTop()).toBeGreaterThan(before);
  await box.press('Enter');
  await expect(box).toHaveValue('');
  const row = page.locator('.gp-inbox__row').filter({ hasText: 'Trip plan' });
  await expect(row.getByText('4 more lines')).toBeVisible();
  const eyes = await page.getByRole('button', { name: 'Dismiss' }).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x)));
  expect(new Set(eyes).size).toBe(1);
  await row.getByText('Trip plan').click();
  await expect(page.getByRole('dialog', { name: 'Inbox item' })).toContainText('book hotel');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await row.getByRole('button', { name: 'Make task' }).click();
  await page.getByRole('menuitem').first().click();
  await expect(page).not.toHaveURL(/title=/);
  await expect(page.getByPlaceholder('Pick a title')).toBeFocused();
  await page.getByRole('button', { name: 'book hotel' }).click();
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page).toHaveURL(/task=/);
  const pane = page.getByRole('region', { name: 'Task' });
  await expect(pane.getByRole('heading', { name: 'book hotel', level: 2 })).toBeVisible();
  await expect(pane).toContainText('Trip plan');
});

test('long item scrolls inside the peek and the box stops at half the window', async ({ page, engine }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${engine.baseURL}/inbox`);
  const box = page.locator('.gp-inbox__capture').getByRole('textbox', { name: 'Capture' });
  await box.fill(Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n'));
  expect((await page.locator('.gp-inbox__capture').boundingBox())!.height).toBeLessThanOrEqual(400);
  await box.press('Enter');
  await page.locator('.gp-inbox__row').filter({ hasText: 'line 0' }).getByText('line 0', { exact: true }).click();
  const body = page.locator('[role="dialog"] .gp-selectable');
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const dialog = (await page.getByRole('dialog').boundingBox())!;
  expect(dialog.height).toBeLessThanOrEqual(800 * 0.64 + 1);
});

test('top bar capture grows downward over the page and keeps its width', async ({ page, engine }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(engine.baseURL);
  const bar = page.getByRole('toolbar', { name: 'Top bar' });
  const root = bar.locator('.gp-capture');
  const box = root.getByRole('textbox', { name: 'Capture to Inbox' });
  const before = (await root.boundingBox())!;
  const barBefore = (await bar.boundingBox())!;
  await box.fill('first');
  await box.press('Shift+Enter');
  await box.pressSequentially('second');
  await expect(root).toHaveClass(/is-expanded/);
  const panel = (await root.locator('.gp-capture__box').boundingBox())!;
  expect(panel.x).toBeCloseTo(before.x, 0);
  expect(panel.width).toBeCloseTo(before.width, 0);
  expect(panel.y).toBeCloseTo(before.y, 0);
  expect(panel.height).toBeGreaterThan(before.height * 3);
  expect((await bar.boundingBox())!.height).toBe(barBefore.height);
  await page.mouse.click(10, 700);
  await expect(root.getByText('+1 line', { exact: true })).toBeVisible();
  await expect(root).not.toHaveClass(/is-expanded/);
});

test('a menu opened from the peek sits above it, and Esc returns to its button', async ({ page, engine }) => {
  await page.request.post(`${engine.baseURL}/api/inbox`, { data: { text: 'Peek menu item' } });
  await page.goto(`${engine.baseURL}/inbox`);
  await page.locator('.gp-inbox__row').filter({ hasText: 'Peek menu item' }).getByText('Peek menu item').click();
  const peek = page.getByRole('dialog', { name: 'Inbox item' });
  const make = peek.getByRole('button', { name: 'Make task' });
  await make.click();
  const item = page.getByRole('menu', { name: 'Make task in' }).getByRole('menuitem').first();
  await expect(item).toBeFocused();
  const box = (await item.boundingBox())!;
  const hit = await page.evaluate(([x, y]: number[]) => !!document.elementFromPoint(x!, y!)?.closest('[role="menu"]'), [box.x + box.width / 2, box.y + box.height / 2]);
  expect(hit).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(peek).toBeVisible();
  await expect(make).toBeFocused();
});
