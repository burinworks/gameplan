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

test('a milestone is archived from its pane and from settings, and comes back', async ({ page, engine }, info) => {
  const { projectSlug: slug, milestoneId, milestoneName: name } = engine.ids;
  const label = page.locator('.tl-gbtn', { hasText: name });

  await page.goto(`${engine.baseURL}/p/${slug}/timeline?milestone=${milestoneId}`);
  const button = page.getByRole('button', { name: 'Archive milestone' });
  await button.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('pane.png') });
  await button.click();
  await expect(page.getByText('Milestone archived')).toBeVisible();
  await expect(label).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('toast.png') });
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(label).toBeVisible();
  await expect(button).toBeVisible();

  await page.goto(`${engine.baseURL}/p/${slug}/settings`);
  const panel = page.getByRole('region', { name: 'Milestones' });
  await expect(panel.getByRole('button', { name: `Archive ${name}` })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Archived/ })).toHaveCount(0);
  await panel.getByRole('button', { name: `Archive ${name}` }).click();
  await panel.getByRole('button', { name: /^Archived/ }).click();
  await expect(panel.getByRole('button', { name: `Unarchive ${name}` })).toBeVisible();
  await page.screenshot({ path: info.outputPath('settings.png'), animations: 'disabled' });
  await panel.getByRole('button', { name: `Unarchive ${name}` }).click();
  await expect(panel.getByRole('textbox', { name: `Name of ${name}` })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Archived/ })).toHaveCount(0);
});
