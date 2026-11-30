import { mkdirSync } from 'node:fs';
import { expect, test as base, type Page } from '@playwright/test';
import { dayOffset, startSeeded, type Seeded } from './seed.js';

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

const SHOTS = 'test-results/screens';
mkdirSync(SHOTS, { recursive: true });

async function shot(page: Page, name: string): Promise<void> {
  const scheme = (await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)) ? 'dark' : 'light';
  await page.screenshot({ path: `${SHOTS}/${name}-${scheme}.png`, animations: 'disabled' });
}

/** Console errors and uncaught exceptions seen by the page. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const task = async (engine: Seeded, id: string) => (await (await fetch(`${engine.baseURL}/api/tasks/${id}`)).json()) as { title: string; status: string; start: string; end: string };

/** Streamable HTTP MCP call as a named client: initialize, then tools/call. */
async function mcpCall(baseURL: string, name: string, args: Record<string, unknown>): Promise<void> {
  const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  // The engine creates the MCP token at startup; the connect route hands it out.
  const { token } = (await (await fetch(`${baseURL}/api/mcp/connect`)).json()) as { token: string };
  headers.authorization = `Bearer ${token}`;
  const post = (body: unknown, extra: Record<string, string> = {}) => fetch(`${baseURL}/mcp`, { method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(body) });
  const init = await post({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'e2e-agent', version: '1.0.0' } },
  });
  expect(init.ok).toBe(true);
  const sid = init.headers.get('mcp-session-id');
  expect(sid).toBeTruthy();
  await init.text();
  const session = { 'mcp-session-id': sid! };
  await (await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, session)).text();
  const res = await post({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }, session);
  const text = await res.text();
  expect(res.ok, text).toBe(true);
  expect(text).not.toContain('"isError":true');
}

test.describe.configure({ mode: 'serial' });

test.describe('smoke', () => {
  test('1 home loads', async ({ page, engine }) => {
    const errors = watchErrors(page);
    await page.goto(engine.baseURL);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByLabel('My plan').getByTestId('plan-row')).toHaveCount(2);
    const review = page.locator('.gp-panel', { has: page.getByRole('heading', { name: 'Needs review' }) });
    await expect(review.locator('.gp-rowitem')).toHaveCount(1);
    await page.waitForLoadState('networkidle');
    await shot(page, 'home');
    expect(errors).toEqual([]);
  });

  test('2 capture, inbox, dismiss', async ({ page, engine }) => {
    await page.goto(engine.baseURL);
    const count = page.getByRole('link', { name: /^Inbox/ }).locator('.gp-nav__count');
    await expect(count).toHaveText('4');
    await page.getByLabel('Capture').fill('Call the accountant');
    await page.getByLabel('Capture').press('Enter');
    await expect(count).toHaveText('5');
    await page.getByRole('link', { name: /^Inbox/ }).click();
    const row = page.locator('.gp-inbox__row', { hasText: 'Call the accountant' });
    await expect(row).toBeVisible();
    await shot(page, 'inbox');
    await row.getByRole('button', { name: 'Dismiss' }).click();
    await expect(count).toHaveText('4');
    await expect(row).toHaveCount(0);
  });

  test('3 review and approve', async ({ page, engine }) => {
    await page.goto(engine.baseURL);
    await page.locator('.gp-rowitem', { hasText: 'Check the figures' }).click();
    const pane = page.getByLabel('Task', { exact: true });
    await expect(pane.getByRole('button', { name: 'Accept' })).toBeVisible();
    await shot(page, 'task-pane');
    await pane.getByRole('button', { name: 'Accept' }).click();
    await expect(pane.locator('.gp-chip', { hasText: /^Done$/ })).toBeVisible();
  });

  test('4 drag a bar, then undo', async ({ page, engine }) => {
    const { dragTask, projectSlug } = engine.ids;
    const before = await task(engine, dragTask);
    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline`);
    const bar = page.locator(`[data-bar="${dragTask}"]`);
    await expect(bar).toBeVisible();
    await bar.scrollIntoViewIfNeeded();
    await shot(page, 'project-timeline');
    const box = (await bar.boundingBox())!;
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 16, y, { steps: 4 });
    await page.mouse.move(x + 32, y, { steps: 4 });
    await page.mouse.up();

    const shifted = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    await expect.poll(async () => (await task(engine, dragTask)).start).toBe(shifted(before.start, 2));
    expect((await task(engine, dragTask)).end).toBe(shifted(before.end, 2));

    // reopen the task in the app (no reload: the undo stack lives in the page): the pane shows the moved dates
    await bar.click();
    const pane = page.getByLabel('Task', { exact: true });
    await expect(pane).toBeVisible();
    await expect(pane.locator('dt', { hasText: 'Start' }).locator('xpath=following-sibling::dd[1]')).toHaveText(/\d/);
    await page.keyboard.press('Escape');
    await expect(pane).toHaveCount(0);
    const mod = (await page.evaluate(() => /mac/i.test(navigator.platform || navigator.userAgent))) ? 'Meta' : 'Control';
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(async () => (await task(engine, dragTask)).start).toBe(before.start);
    expect((await task(engine, dragTask)).end).toBe(before.end);
  });

  test('5 agent write shows live', async ({ page, engine }) => {
    const { dragTask, projectSlug } = engine.ids;
    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline?task=${dragTask}`);
    const pane = page.getByLabel('Task', { exact: true });
    await expect(pane.getByRole('heading', { level: 2, name: 'Interview notes', exact: true })).toBeVisible();
    await mcpCall(engine.baseURL, 'update_task', { id: dragTask, title: 'Interview notes, round two' });
    await expect(pane.getByRole('heading', { level: 2, name: 'Interview notes, round two' })).toBeVisible();
    await expect(page.locator(`[data-bar="${dragTask}"].is-changed`)).toBeVisible({ timeout: 1500 });
    expect((await task(engine, dragTask)).title).toBe('Interview notes, round two');
  });

  test('6 settings dark theme', async ({ page, engine }) => {
    await page.goto(`${engine.baseURL}/settings`);
    await expect(page.getByLabel('Settings', { exact: true })).toBeVisible();
    await shot(page, 'settings');
    await page.getByRole('radio', { name: 'Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('7 no horizontal scroll at the minimum window', async ({ page, engine }) => {
    await page.setViewportSize({ width: 1080, height: 680 });
    for (const path of ['/', '/inbox', '/settings', `/p/${engine.ids.projectSlug}/timeline`]) {
      await page.goto(engine.baseURL + path);
      await page.waitForLoadState('networkidle');
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(1080);
    }
  });

  test('8 copy guard', async ({ page, engine }) => {
    for (const path of ['/', '/inbox', '/settings', `/p/${engine.ids.projectSlug}/list`]) {
      await page.goto(engine.baseURL + path);
      await page.waitForLoadState('networkidle');
      const bad = await page.evaluate(() => {
        const re = /!|Create a new|here or ask/;
        const hits: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          if (!el || ['SCRIPT', 'STYLE'].includes(el.tagName)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || getComputedStyle(el).visibility === 'hidden') continue;
          const t = n.textContent ?? '';
          if (re.test(t)) hits.push(t.trim());
        }
        return hits;
      });
      expect(bad, path).toEqual([]);
    }
  });
  test('9 timeline: collapse, quick task, focus, filters', async ({ page, engine }) => {
    const { projectSlug, milestoneId, milestoneName, dragTask, p1Task } = engine.ids;
    const errors = watchErrors(page);
    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline`);
    const bar = page.locator(`[data-bar="${dragTask}"]`);
    await expect(bar).toBeVisible();
    await page.waitForLoadState('networkidle');
    await shot(page, 'timeline-expanded');

    // (a) collapse: the line and the diamond stay, the task rows go
    const group = page.locator(`[data-group="${milestoneId}"]`);
    await group.getByRole('button', { name: `Collapse ${milestoneName}` }).click();
    await expect(bar).toHaveCount(0);
    await expect(page.locator(`[data-group-line="${milestoneId}"]`)).toBeVisible();
    await expect(page.locator('[data-milestone]').first()).toBeVisible();
    await shot(page, 'timeline-collapsed');
    await group.getByRole('button', { name: `Expand ${milestoneName}` }).click();
    await expect(bar).toBeVisible();

    // (b) quick task from the milestone menu: a 7-day bar
    await group.getByRole('button', { name: milestoneName, exact: true }).click();
    const quick = page.getByRole('region', { name: 'Quick task' });
    await expect(quick).toBeVisible();
    await quick.getByLabel('Task name').fill('Quick scratch task');
    await quick.getByRole('radio', { name: '7d' }).click();
    await quick.getByRole('button', { name: 'Add task' }).click();
    const find = async () => {
      const tree = (await (await fetch(`${engine.baseURL}/api/projects/${projectSlug}`)).json()) as { milestones: { tasks: { id: string; title: string; start: string; end: string }[] }[] };
      return tree.milestones.flatMap((m) => m.tasks).find((t) => t.title === 'Quick scratch task');
    };
    await expect.poll(find).toBeTruthy();
    const q = (await find())!;
    expect((Date.parse(q.end) - Date.parse(q.start)) / 86_400_000).toBe(6);
    await expect(page.locator(`[data-bar="${q.id}"]`)).toBeVisible();
    await page.keyboard.press('Escape');

    // (c) a task label opens the pane and the bar sits in the middle third of the plane
    await page.locator('[data-row-label]', { hasText: 'Interview notes' }).click();
    const pane = page.getByLabel('Task', { exact: true });
    await expect(pane).toBeVisible();
    await expect(pane.getByRole('button', { name: 'Edit task' })).toBeVisible();
    await shot(page, 'task-pane-readonly');
    await expect
      .poll(async () => {
        const plane = (await page.locator('.tl-main').boundingBox())!;
        const b = (await bar.boundingBox())!;
        const c = b.x + b.width / 2;
        return c > plane.x + plane.width / 3 && c < plane.x + (plane.width * 2) / 3;
      })
      .toBe(true);
    await page.keyboard.press('Escape');

    // (d) Filters P1: only the P1 bar remains
    await page.getByRole('button', { name: /^Filters/ }).click();
    const pop = page.getByRole('dialog', { name: 'Filters' });
    await pop.getByRole('button', { name: 'P1', exact: true }).click();
    await shot(page, 'filters');
    await page.keyboard.press('Escape');
    await expect(page.locator(`[data-bar="${p1Task}"]`)).toBeVisible();
    await expect(page.locator('[data-bar]')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('10 archive, read-only, unarchive, delete', async ({ page, engine }) => {
    const post = async (method: string, path: string, body: unknown) => (await fetch(`${engine.baseURL}${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
    const mk = async (name: string) => (await post('POST', '/api/projects', { name, template: 'report', startDate: '2026-01-05' })) as { id: string; slug: string };
    const old = await mk('Old archive');
    await post('POST', '/api/projects', { name: 'Scratch project', template: 'report', startDate: '2026-01-05' });
    const scratch = (await (await fetch(`${engine.baseURL}/api/projects`)).json()) as { slug: string; name: string }[] | { projects: { slug: string; name: string }[] };
    const list = Array.isArray(scratch) ? scratch : scratch.projects;
    const scratchSlug = list.find((p) => p.name === 'Scratch project')!.slug;

    // (e) archive from the project menu, find it on the Archived page, open it read-only, unarchive
    await page.goto(`${engine.baseURL}/p/${old.slug}/timeline`);
    await page.getByRole('button', { name: 'Old archive' }).first().click();
    await page.getByRole('menuitem', { name: 'Archive' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive', exact: true }).click();
    await page.goto(`${engine.baseURL}/archive`);
    await expect(page.getByRole('heading', { name: /Archived/ })).toBeVisible();
    await page.getByRole('link', { name: 'Old archive' }).click();
    const banner = page.getByRole('status', { name: 'Archived' });
    await expect(banner).toContainText('read-only');
    await shot(page, 'archived-project');
    await banner.getByRole('button', { name: 'Unarchive' }).click();
    await expect(banner).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Old archive' }).first()).toBeVisible();

    // settings: Danger zone and a milestone colour picker
    await page.goto(`${engine.baseURL}/p/${old.slug}/settings`);
    const danger = page.getByLabel('Danger zone');
    await expect(danger).toBeVisible();
    await shot(page, 'danger-zone');

    // (f) delete the scratch project through the sheet
    await page.goto(`${engine.baseURL}/p/${scratchSlug}/settings`);
    await page.getByLabel('Danger zone').getByRole('button', { name: 'Delete…' }).click();
    const sheet = page.getByRole('dialog');
    const del = sheet.getByRole('button', { name: 'Delete project' });
    await expect(del).toBeDisabled();
    await sheet.getByLabel('Type the project name to confirm').fill('Scratch project');
    await expect(del).toBeEnabled();
    await del.click();
    await expect(page).toHaveURL(`${engine.baseURL}/`);
    expect((await fetch(`${engine.baseURL}/api/projects/${scratchSlug}`)).status).toBe(404);
  });

  test('11 colour picker in settings', async ({ page, engine }) => {
    await page.goto(`${engine.baseURL}/p/${engine.ids.projectSlug}/settings`);
    await page.getByRole('button', { name: /colou?r/i }).first().click();
    await expect(page.locator('.gp-cp')).toBeVisible();
    await expect(page.locator('.gp-cp')).toHaveCSS('opacity', '1');
    await shot(page, 'colour-picker');
  });

  test('12 agent renames a to-do while the pane is open', async ({ page, engine }) => {
    const { dragTask, projectSlug, todoId } = engine.ids;
    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline?task=${dragTask}`);
    const pane = page.getByLabel('Task', { exact: true });
    await pane.getByRole('tab', { name: /To-dos/ }).click();
    await expect(pane.getByText('Call the editor')).toBeVisible();
    await mcpCall(engine.baseURL, 'update_todo', { id: todoId, title: 'Call the editor tomorrow' });
    await expect(pane.getByText('Call the editor tomorrow')).toBeVisible();
  });

  test('13 edit a task in the same form as New task', async ({ page, engine }) => {
    const { projectSlug, milestoneId } = engine.ids;
    const call = async <T,>(method: string, path: string, body?: unknown): Promise<T> =>
      (await (await fetch(`${engine.baseURL}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })).json()) as T;
    const made = await call<{ id: string }>('POST', `/api/milestones/${milestoneId}/tasks`, {
      title: 'Write the methods section',
      start: dayOffset(3),
      end: dayOffset(9),
      description: 'Two pages, plain words.',
      todos: [{ title: 'Outline' }, { title: 'First draft' }, { title: 'Edit for length' }],
      links: [{ url: 'https://example.com/methods' }],
    });

    // New task, filled in the same way
    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline?new=task&milestone=${milestoneId}`);
    const create = page.getByRole('region', { name: 'New task' });
    await create.getByRole('textbox', { name: 'Title' }).fill('Write the methods section');
    const add = create.getByRole('textbox', { name: 'Add a to-do' });
    for (const t of ['Outline', 'First draft', 'Edit for length']) {
      await add.fill(t);
      await add.press('Enter');
    }
    await create.getByRole('textbox', { name: 'Context' }).fill('Two pages, plain words.');
    await create.getByRole('button', { name: 'Link' }).click();
    await create.getByRole('textbox', { name: 'Link address' }).fill('https://example.com/methods');
    await create.getByRole('textbox', { name: 'Link address' }).press('Enter');
    await create.getByRole('textbox', { name: 'Title' }).focus();
    await shot(page, 'edit-form-new');
    await create.getByRole('button', { name: 'Cancel' }).click();

    // Edit: the same form, filled in with the task
    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline?task=${made.id}`);
    await page.getByLabel('Task', { exact: true }).getByRole('button', { name: 'Edit task' }).click();
    const form = page.getByRole('region', { name: 'Edit task' });
    await expect(form.getByRole('textbox', { name: 'Title' })).toHaveValue('Write the methods section');
    await expect(form.getByRole('button', { name: 'Save task' })).toBeDisabled();
    await expect(form.getByRole('tablist')).toHaveCount(0);
    await shot(page, 'edit-form-edit');

    await form.getByRole('textbox', { name: 'Title' }).fill('Write the methods section, v2');
    await form.getByRole('radio', { name: 'P1' }).click();
    await form.getByRole('textbox', { name: 'To-do 1' }).fill('Outline the steps');
    await form.getByRole('button', { name: 'Save task' }).click();
    const pane = page.getByLabel('Task', { exact: true });
    await expect(pane.getByRole('heading', { name: 'Write the methods section, v2' })).toBeVisible();
    const after = await call<{ title: string; priority: string; todos: { title: string }[] }>('GET', `/api/tasks/${made.id}`);
    expect(after.priority).toBe('p1');
    expect(after.todos.map((t) => t.title)).toEqual(['Outline the steps', 'First draft', 'Edit for length']);
  });

  test('14 to-dos in stages: drag across blocks sets the dependency', async ({ page, engine }) => {
    const { projectSlug, milestoneId } = engine.ids;
    const call = async <T,>(method: string, path: string, body?: unknown): Promise<T> =>
      (await (await fetch(`${engine.baseURL}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })).json()) as T;
    const made = await call<{ id: string }>('POST', `/api/milestones/${milestoneId}/tasks`, { title: 'Prepare the appendix', start: dayOffset(5), end: dayOffset(11) });
    const todos = await call<{ id: string; title: string }[]>('POST', `/api/tasks/${made.id}/todos`, [
      { title: 'Collect the sources' },
      { title: 'Read the papers' },
      { title: 'Outline the appendix', after: [0, 1] },
      { title: 'Plan the figures', after: [0, 1] },
      { title: 'Write the draft', after: [2] },
    ]);
    await call('PATCH', `/api/todos/${todos[0]!.id}`, { done: true });

    await page.goto(`${engine.baseURL}/p/${projectSlug}/timeline?task=${made.id}`);
    const pane = page.getByLabel('Task', { exact: true });
    await pane.getByRole('tab', { name: /To-dos/ }).click();
    await expect(pane.locator('.gp-todos__gap')).toHaveCount(2);
    await expect(pane.locator('[data-todo]')).toHaveCount(5);
    await expect(pane.getByText(/Waits for/)).toHaveCount(0);
    await shot(page, 'todos-stages');

    // Drag "Plan the figures" (block 2) into the last block, next to "Write the draft".
    const plan = pane.locator('[data-todo]', { hasText: 'Plan the figures' });
    const draft = pane.locator('[data-todo]', { hasText: 'Write the draft' });
    const a = (await plan.locator('.gp-todo__title').boundingBox())!;
    const b = (await draft.boundingBox())!;
    await page.mouse.move(a.x + a.width + 8, a.y + a.height / 2);
    await page.mouse.down();
    const y = b.y + b.height - 4;
    for (let i = 1; i <= 6; i++) await page.mouse.move(a.x + a.width + 8, a.y + a.height / 2 + ((y - a.y - a.height / 2) * i) / 6);
    await expect(plan).toHaveClass(/is-lifted/);
    await shot(page, 'todos-stages-drag');
    await page.mouse.up();
    await expect(plan).toHaveAttribute('data-block', '2');
    await expect
      .poll(async () => (await call<{ todos: { id: string; after: string[] }[] }>('GET', `/api/tasks/${made.id}`)).todos.find((t) => t.id === todos[3]!.id)!.after)
      .toEqual([todos[2]!.id]);
  });
});
