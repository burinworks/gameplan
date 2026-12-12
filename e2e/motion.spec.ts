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

const projectUrl = (engine: Seeded) => `${engine.baseURL}/p/${engine.ids.projectSlug}/timeline`;

async function pressAndRead(page: Page, selector: string): Promise<string> {
  const btn = page.locator(selector).first();
  const box = (await btn.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(150);
  const t = await btn.evaluate((el) => getComputedStyle(el).transform);
  await page.mouse.up();
  return t;
}

test('a button press scales to 0.97', async ({ page, engine }) => {
  await page.goto(projectUrl(engine));
  const t = await pressAndRead(page, '.gp-btn--secondary');
  expect(t).toMatch(/^matrix\(0\.97, 0, 0, 0\.97,/);
});

test('menus grow from their trigger side', async ({ page, engine }) => {
  await page.goto(projectUrl(engine));
  await page.locator('.pj-title').click();
  const start = page.getByRole('menu');
  await expect(start).toBeVisible();
  expect(await start.evaluate((el) => getComputedStyle(el).transformOrigin)).toMatch(/^0px /);
  await page.keyboard.press('Escape');
  await page.locator('.gp-sidebar').getByRole('button', { name: /menu$/ }).click();
  const end = page.getByRole('menu');
  await expect(end).toBeVisible();
  const [origin, width] = await end.evaluate((el) => [getComputedStyle(el).transformOrigin, (el as HTMLElement).offsetWidth]);
  expect(parseFloat(origin as string)).toBeCloseTo(width as number, 0);
});

test('the segmented pill slides on 200ms ease-in-out', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/settings`);
  const pill = page.locator('.gp-seg[data-ready] .gp-seg__pill').first();
  await expect(pill).toBeAttached();
  const [dur, ease] = await pill.evaluate((el) => [getComputedStyle(el).transitionDuration, getComputedStyle(el).transitionTimingFunction]);
  expect(dur).toContain('0.2s');
  expect(ease).toContain('cubic-bezier(0.77, 0, 0.175, 1)');
});

test('Esc closes a menu at once', async ({ page, engine }) => {
  await page.goto(projectUrl(engine));
  await page.locator('.pj-title').click();
  await expect(page.getByRole('menu')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await page.locator('.gp-menu').count()).toBe(0);
});

test('reduced motion drops the press scale and keeps fades', async ({ page, engine }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(projectUrl(engine));
  expect(await pressAndRead(page, '.gp-btn--secondary')).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await page.locator('.gp-sidebar').getByRole('button', { name: 'New project' }).click();
  const card = page.locator('.gp-sheet');
  await expect(card).toBeVisible();
  const [props, durs] = await card.evaluate((el) => [getComputedStyle(el).transitionProperty, getComputedStyle(el).transitionDuration]);
  expect(props).toContain('opacity');
  expect(durs).not.toMatch(/^0s(, 0s)*$/);
});

test('tooltips: the first waits, a neighbour shows at once', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/settings/appearance`);
  const swatches = page.locator('.gp-set-swatch');
  await swatches.nth(0).hover();
  await page.waitForTimeout(450);
  await expect(page.locator('.gp-tooltip[data-state="open"]')).toBeVisible();
  await swatches.nth(1).hover();
  await page.waitForTimeout(50);
  const tip = page.locator('.gp-tooltip[data-state="open"]');
  await expect(tip).toHaveCount(1);
  expect(await tip.getAttribute('data-instant')).toBe('');
});

test('inbox row menus are not clipped by the row', async ({ page, engine }) => {
  await page.goto(`${engine.baseURL}/inbox`);
  const row = page.locator('.gp-inbox__row').first();
  for (const name of ['Make task', 'Add as to-do']) {
    await row.getByRole('button', { name }).click();
    const menu = page.locator('.gp-inbox__menu');
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    const rowBox = (await row.boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(rowBox.y + rowBox.height + 20);
    const hit = await page.evaluate(([x, y]: number[]) => !!document.elementFromPoint(x!, y!)?.closest('.gp-inbox__menu'), [box.x + box.width / 2, box.y + box.height - 8]);
    expect(hit).toBe(true);
    await page.getByRole('heading', { level: 1 }).click();
    await expect(menu).toHaveCount(0);
  }
});

test('a long inbox title does not widen its row', async ({ page, engine }) => {
  await page.request.post(`${engine.baseURL}/api/inbox`, { data: { text: 'Talk to the client about the delayed delivery and decide whether to cut scope or push the milestone. '.repeat(3) } });
  await page.goto(`${engine.baseURL}/inbox`);
  await page.locator('.gp-inbox__row').first().waitFor();
  const [list, rows] = await page.evaluate(() => [
    document.querySelector('.gp-inbox__list')!.getBoundingClientRect().width,
    [...document.querySelectorAll('.gp-inbox__row')].map((r) => r.getBoundingClientRect().width),
  ]);
  for (const w of rows as number[]) expect(w).toBeLessThanOrEqual((list as number) + 0.5);
});
