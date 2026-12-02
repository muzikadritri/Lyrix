// UI smoke test for the packaged Windows app (run in CI after the silent install).
//   node scripts/desktop-smoke-test.mjs <path-to-Lyrix.exe-or-electron> <screenshot-dir> [app-dir]
// Launches the app with offline fixtures (LYRIX_FIXTURES=1), walks the main
// flows and saves screenshots. Exits non-zero on failure or console errors.
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright-core');
} catch {
  pw = require('playwright');
}
const { _electron: electron } = pw;

const [exe, outDir = 'screenshots', appDir] = process.argv.slice(2);
if (!exe) {
  console.error('usage: desktop-smoke-test.mjs <exe> [screenshot-dir] [app-dir]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const userData = mkdtempSync(join(tmpdir(), 'lyrix-smoke-'));

const app = await electron.launch({
  executablePath: resolve(exe),
  args: appDir ? [resolve(appDir)] : [],
  env: { ...process.env, LYRIX_FIXTURES: '1', LYRIX_USER_DATA: userData, ELECTRON_ENABLE_LOGGING: '1' },
  timeout: 60_000,
});

const errors = [];
const page = await app.firstWindow();
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

const shot = async (name) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(outDir, `${name}.png`) });
  console.log('screenshot', name);
};

const step = async (name, fn) => {
  try {
    await fn();
    console.log('ok  ', name);
  } catch (err) {
    console.error('FAIL', name, err?.message ?? err);
    await page.screenshot({ path: join(outDir, `FAILED-${name.replace(/\W+/g, '-')}.png`) }).catch(() => {});
    throw err;
  }
};

let failed = false;
try {
  await step('window shows', async () => {
    await page.waitForLoadState('domcontentloaded');
    const info = await app.evaluate(({ BrowserWindow, app: a }) => {
      const w = BrowserWindow.getAllWindows()[0];
      return { title: w?.getTitle(), visible: w?.isVisible(), bounds: w?.getBounds(), version: a.getVersion(), name: a.getName() };
    });
    console.log('window', JSON.stringify(info));
    if (!info.visible) throw new Error('main window is not visible');
  });

  await step('home renders chart', async () => {
    await page.getByText('Neon Harbor').first().waitFor({ timeout: 20_000 });
    await shot('01-home');
  });

  await step('search', async () => {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('harbor', { delay: 30 });
    await page.getByText('The Midnight Static').first().waitFor({ timeout: 10_000 });
    await shot('02-search');
  });

  await step('open lyrics', async () => {
    await page.getByText('Neon Harbor').first().click();
    await page.getByText('Streetlights hum a borrowed tune').first().waitFor({ timeout: 15_000 });
    await shot('03-song');
  });

  await step('sing-along clock advances lyrics', async () => {
    await page.keyboard.press('Space');
    await page.waitForTimeout(2500);
    await shot('04-lyrics-playing');
    await page.keyboard.press('Space');
  });
} catch {
  failed = true;
} finally {
  await app.close().catch(() => {});
}

const relevant = errors.filter((e) => !/favicon|DevTools|Autofill/i.test(e));
if (relevant.length) {
  console.error('Console errors:\n' + relevant.join('\n'));
  failed = true;
}
process.exit(failed ? 1 : 0);
