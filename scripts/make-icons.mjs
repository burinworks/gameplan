// Renders src-tauri/icons/src/*.svg to PNGs with Playwright's Chromium, then lets `tauri icon` make the app icon set.
// Run after changing an icon SVG: node scripts/make-icons.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = new URL('..', import.meta.url).pathname;
const icons = join(root, 'src-tauri', 'icons');
const shots = [
  ['app.svg', 1024, join(icons, 'src', 'app.png')],
  ['tray.svg', 18, join(icons, 'tray-template.png'), 1],
  ['tray.svg', 18, join(icons, 'tray-template@2x.png'), 2],
];
const browser = await chromium.launch();
for (const [file, size, out, scale = 1] of shots) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: scale });
  const svg = readFileSync(join(icons, 'src', file), 'utf8');
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.locator('svg').screenshot({ path: out, omitBackground: true });
  await page.close();
}
await browser.close();
execFileSync('npx', ['tauri', 'icon', join(icons, 'src', 'app.png'), '-o', icons], { cwd: root, stdio: 'inherit' });
