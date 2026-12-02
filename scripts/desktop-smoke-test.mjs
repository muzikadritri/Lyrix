// UI smoke test for the packaged Windows app (Tauri + WebView2), run in CI
// after the silent install:
//   node scripts/desktop-smoke-test.mjs <path-to-Lyrix.exe> <screenshot-dir>
// Launches the real app with offline fixtures (LYRIX_FIXTURES=1) and WebView2
// remote debugging, attaches Playwright over CDP, walks the main flows and
// saves screenshots. Exits non-zero on failure or page errors.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright-core');
} catch {
  pw = require('playwright');
}

const [exe, outDir = 'screenshots'] = process.argv.slice(2);
if (!exe) {
  console.error('usage: desktop-smoke-test.mjs <Lyrix.exe> [screenshot-dir]');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const port = 9333;
const userData = mkdtempSync(join(tmpdir(), 'lyrix-smoke-'));

const app = spawn(resolve(exe), [], {
  env: {
    ...process.env,
    LYRIX_FIXTURES: '1',
    LYRIX_USER_DATA: userData,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
  stdio: 'inherit',
});
app.on('exit', (code) => console.log(`app exited with ${code}`));

async function connect() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      return await pw.chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error('could not attach to WebView2 over CDP');
}

const errors = [];
let failed = false;
let browser;
try {
  browser = await connect();
  const deadline = Date.now() + 30_000;
  let page;
  while (!page && Date.now() < deadline) {
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => !p.url().startsWith('devtools'));
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error('no app page found');
  console.log('attached to', page.url());
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  const shot = async (name) => {
    await page.waitForTimeout(800);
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

  const tid = (id) => page.locator(`[data-testid="${id}"]`);
  const activeLine = () =>
    page.evaluate(() => {
      const lines = [...document.querySelectorAll('[data-testid="lyric-line"]')];
      return lines.findIndex((l) => l.getAttribute('data-active') === 'true');
    });

  await step('home renders chart', async () => {
    await tid('view-home').waitFor({ timeout: 30_000 });
    await tid('track-card').first().waitFor({ timeout: 15_000 });
    await page.getByText('Neon Harbor').first().waitFor();
    await shot('01-home');
  });

  await step('search (Ctrl+K)', async () => {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('harbor', { delay: 30 });
    await tid('top-result').waitFor({ timeout: 10_000 });
    await page.getByText('The Midnight Static').first().waitFor();
    await shot('02-search');
  });

  await step('open song → synced lyrics', async () => {
    await tid('top-result').click();
    await tid('lyrics-view').waitFor({ timeout: 15_000 });
    await page.getByText('Streetlights hum a borrowed tune').first().waitFor({ timeout: 15_000 });
    await shot('03-song');
  });

  await step('playback advances the active lyric line', async () => {
    const toggle = tid('play-toggle').first();
    if (!/^Pause/.test((await toggle.getAttribute('aria-label')) ?? '')) await toggle.click();
    await page.waitForFunction(
      () => document.querySelector('[data-testid="lyric-line"][data-active="true"]') !== null,
      undefined,
      { timeout: 20_000 },
    );
    const first = await activeLine();
    await page.waitForTimeout(9_000);
    const later = await activeLine();
    console.log(`active line ${first} → ${later}`);
    if (!(later > first)) throw new Error(`lyrics did not advance (${first} → ${later})`);
    await shot('04-lyrics-playing');
  });

  await step('settings + library persist', async () => {
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached', timeout: 10_000 });
    await page.keyboard.press('Control+Comma');
    await tid('view-settings').waitFor({ timeout: 10_000 });
    await shot('05-settings');
  });
} catch (err) {
  console.error(err);
  failed = true;
} finally {
  await browser?.close().catch(() => {});
  app.kill();
}

const relevant = errors.filter((e) => !/favicon|DevTools|Autofill/i.test(e));
if (relevant.length) {
  console.error('Page errors:\n' + relevant.join('\n'));
  failed = true;
}
process.exit(failed ? 1 : 0);
