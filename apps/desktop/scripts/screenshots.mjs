#!/usr/bin/env node
/**
 * UI screenshots + flow check for the Lyrix Windows renderer.
 *
 * Serves the built renderer (dist/renderer) to Playwright Chromium, which is
 * the same engine as WebView2 on Windows, and fakes the Tauri IPC layer
 * (window.__TAURI_INTERNALS__) so the real bridge code runs in fixtures mode:
 * the fictional catalogue in @lyrix/shared, with no network.
 *
 *   npm run build:renderer -w @lyrix/desktop
 *   node apps/desktop/scripts/screenshots.mjs [outDir]
 *
 * Playwright isn't a dependency of the app. The script uses whatever copy
 * `require('playwright')` resolves (a global install works).
 */
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(here, '../dist/renderer');
const OUT = resolve(process.argv[2] ?? join(here, '../screenshots'));
mkdirSync(OUT, { recursive: true });
const ORIGIN = 'http://tauri.localhost';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

/** Runs in the page before any app code: a stand-in for Tauri's IPC. */
function fakeTauri() {
  const store = new Map();
  const callbacks = new Map();
  const log = [];
  let nextId = 1;
  let host = { running: false, port: 8787, urls: [], localUrl: null, error: null };
  window.__ipcLog = log;
  window.__storage = store;
  window.isTauri = true;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    plugins: { path: { sep: '\\', delimiter: ';' } },
    callbacks,
    transformCallback(cb, once) {
      const id = nextId++;
      callbacks.set(id, (data) => {
        if (once) callbacks.delete(id);
        return cb?.(data);
      });
      return id;
    },
    unregisterCallback: (id) => callbacks.delete(id),
    runCallback: (id, data) => callbacks.get(id)?.(data),
    convertFileSrc: (path, protocol = 'asset') => `http://${protocol}.localhost/${encodeURIComponent(path)}`,
    async invoke(cmd, args = {}) {
      log.push({ cmd, args });
      switch (cmd) {
        case 'app_info':
          return {
            version: '1.0.0',
            fixtures: true,
            platform: 'windows',
            supportsMaterial: false,
            dataDir: 'C:\\Users\\Ava\\AppData\\Roaming\\app.lyrix.desktop',
            tauri: '2.13.0',
          };
        case 'take_launch_files':
          return [];
        case 'storage_get':
          return store.has(args.key) ? store.get(args.key) : null;
        case 'storage_set':
          store.set(args.key, args.value);
          return null;
        case 'storage_remove':
          store.delete(args.key);
          return null;
        case 'http_get_json':
          // Fixtures mode must never reach the network.
          throw new Error(`unexpected network request: ${args.url}`);
        case 'sync_host_status':
          return host;
        case 'sync_host_start':
          host = { running: true, port: args.port ?? 8787, urls: ['http://192.168.1.24:8787'], localUrl: 'http://127.0.0.1:8787', error: null };
          return host;
        case 'sync_host_stop':
          host = { ...host, running: false, urls: [] };
          return host;
        case 'plugin:event|listen':
          return args.handler;
        case 'plugin:window|is_maximized':
        case 'plugin:window|is_fullscreen':
          return false;
        case 'plugin:window|is_visible':
          return true;
        case 'plugin:dialog|open':
          return null;
        default:
          return null; // set_window_material, set_taskbar_progress, plugin:window|show, ...
      }
    },
  };
}

const STEP_TIMEOUT = 10_000;
const TOTAL_TIMEOUT = 180_000;
const errors = [];
const shots = [];
let browser;
let current = 'start';

/** Run one named step; a failure says which step broke and why. */
async function step(name, fn) {
  current = name;
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    throw new Error(`step "${name}" failed after ${Date.now() - t0} ms: ${String(e.message ?? e).split('\n')[0]}`);
  }
}

async function main() {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark', deviceScaleFactor: 1 });
  context.setDefaultTimeout(STEP_TIMEOUT);
  context.setDefaultNavigationTimeout(STEP_TIMEOUT);
  await context.route(`${ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const file = join(DIST, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    try {
      const body = await readFile(file);
      await route.fulfill({ status: 200, body, contentType: MIME[extname(file)] ?? 'application/octet-stream' });
    } catch {
      await route.fulfill({ status: 404, body: 'not found' });
    }
  });
  await context.addInitScript(fakeTauri);
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));

  const tid = (id) => page.getByTestId(id);
  /** Screenshot once transient toasts are gone and springs have settled. */
  const shot = async (name) =>
    step(`screenshot ${name}`, async () => {
      await page.mouse.move(4, 400);
      await page.locator('.toast').first().waitFor({ state: 'detached', timeout: 6000 }).catch(() => undefined);
      await page.waitForTimeout(450);
      const path = join(OUT, `${name}.png`);
      await page.screenshot({ path });
      shots.push(path);
      console.log('saved', path);
    });
  const clearSearch = () => tid('search-input').fill('');

  await step('boot', async () => {
    await page.goto(`${ORIGIN}/index.html`);
    await page.waitForFunction(() => document.documentElement.classList.contains('is-ready'));
    await tid('view-home').waitFor();
    await tid('track-card').first().waitFor();
    await page.waitForTimeout(600); // artwork fade-in
  });
  await shot('01-home');

  await step('search "harbor" with Ctrl+K', async () => {
    await page.keyboard.press('Control+K');
    await tid('search-input').fill('harbor');
    await tid('top-result').waitFor();
  });
  await shot('02-search-harbor');

  await step('open lyrics with ArrowDown + Enter and seek to a verse', async () => {
    await tid('search-input').press('ArrowDown');
    await tid('search-input').press('Enter');
    await tid('lyrics-view').waitFor();
    await tid('lyric-line').nth(8).waitFor();
    await page.waitForTimeout(700); // entrance animation
    await tid('lyric-line').nth(8).click();
    await page.waitForTimeout(2300); // let the line fill and the scroll settle
  });
  await step('check the active line is sharp and centred', async () => {
    const r = await page.evaluate(() => {
      const view = document.querySelector('[data-testid="lyrics-view"]');
      const sc = document.querySelector('[data-testid="lyrics-scroll"]');
      const lines = document.querySelectorAll('[data-testid="lyric-line"][data-active="true"]');
      const a = lines[0];
      if (!a || !sc || !view) return { count: lines.length };
      const sr = sc.getBoundingClientRect();
      const ar = a.getBoundingClientRect();
      return {
        count: lines.length,
        offset: Math.round(ar.top + ar.height / 2 - (sr.top + sr.height / 2)),
        filter: getComputedStyle(a).filter,
        viewTop: Math.round(view.getBoundingClientRect().top),
        ancestorsScrolled: [view, ...view.querySelectorAll('*')].filter((el) => el !== sc && el.scrollTop > 0).length + document.scrollingElement.scrollTop,
      };
    });
    if (r.count !== 1) throw new Error(`expected exactly 1 active lyric line, got ${r.count}`);
    if (Math.abs(r.offset) > 40) throw new Error(`active line is ${r.offset}px off the scroller's centre`);
    if (r.filter !== 'none') throw new Error(`active line has filter ${r.filter}`);
    if (r.viewTop !== 0 || r.ancestorsScrolled) throw new Error(`lyrics view shifted (top ${r.viewTop}, scrolled ancestors ${r.ancestorsScrolled})`);
    console.log(`active line centred (offset ${r.offset}px), sharp, view not shifted`);
  });
  await step('favorite from the lyrics view', () => tid('lyrics-view').getByRole('button', { name: 'Add to Favorites' }).click());
  await shot('03-lyrics-neon-harbor');

  await step('new playlist from the lyrics view', async () => {
    await tid('lyrics-view').getByRole('button', { name: 'Add to playlist' }).click();
    await page.getByRole('menuitem', { name: 'New playlist…' }).click();
    await page.getByLabel('Name').fill('Night Drive');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' }).catch(() => undefined);
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached' });
  });

  await step('add songs to the playlist from search results', async () => {
    await page.keyboard.press('Control+K');
    await tid('search-input').fill('a');
    await tid('track-row').first().waitFor();
    for (const id of ['900000002', '900000003', '900000005']) {
      const row = page.locator(`[data-testid="track-row"][data-track-id$="${id}"]`).first();
      await row.hover();
      await row.getByRole('button', { name: 'More options' }).click();
      await page.getByRole('menuitem', { name: 'Night Drive' }).click();
    }
    const fav = page.locator('[data-testid="track-row"][data-track-id$="900000003"]').first();
    await fav.hover();
    await fav.getByRole('button', { name: 'Add to Favorites' }).click();
    await clearSearch();
  });

  await step('library favorites', async () => {
    await tid('nav-favorites').click();
    await tid('view-library').waitFor();
    await tid('track-row').nth(1).waitFor();
  });
  await shot('04-library-favorites');
  await step('library playlists', async () => {
    await tid('nav-playlists').click();
    await tid('playlist-card').first().waitFor();
  });
  await shot('05-library-playlists');
  await step('open playlist', async () => {
    await tid('playlist-card').first().click();
    await tid('view-playlist').waitFor();
    await tid('track-row').nth(3).waitFor();
  });
  await shot('06-playlist');

  await step('settings with Ctrl+,', async () => {
    await page.keyboard.press('Control+Comma');
    await tid('view-settings').waitFor();
  });
  await shot('07-settings');
  await step('turn on "Host sync on this PC"', async () => {
    await tid('setting-host-sync').getByRole('switch').click();
    await page.locator('.host-url').first().waitFor();
    await tid('setting-host-sync').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.mouse.wheel(0, -60);
  });
  await shot('08-settings-host-sync');

  await step('account sign-in', async () => {
    await tid('nav-account').click();
    await tid('auth-form').waitFor();
  });
  await shot('09-account-sign-in');

  await step('narrow 960px window', async () => {
    await page.setViewportSize({ width: 960, height: 720 });
    await tid('nav-home').click();
    await tid('view-home').waitFor();
  });
  await shot('10-narrow-960-home');
  await step('lyrics with Ctrl+L at 960px', async () => {
    await page.keyboard.press('Control+L');
    await tid('lyrics-view').waitFor();
    await page.waitForTimeout(900);
  });
  await shot('11-narrow-960-lyrics');
  await step('close lyrics with Esc', async () => {
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached' });
  });

  await step('light theme search', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: 'light' });
    await tid('nav-search').click();
    await tid('search-input').fill('signal');
    await tid('top-result').waitFor();
  });
  await shot('12-light-search');

  await step('persistence + no network', async () => {
    const keys = await page.evaluate(() => [...window.__storage.keys()]);
    if (!keys.some((k) => k.includes('library'))) throw new Error(`library not persisted via storage_set (keys: ${keys.join(', ')})`);
    if (!keys.includes('lyrix.desktop.v1')) throw new Error('host-sync toggle not remembered');
    const net = await page.evaluate(() => window.__ipcLog.filter((c) => c.cmd === 'http_get_json').length);
    if (net) throw new Error(`${net} http_get_json calls in fixtures mode`);
  });
}

const watchdog = setTimeout(() => {
  console.error(`\ntimed out after ${TOTAL_TIMEOUT / 1000} s during step "${current}"`);
  process.exit(2);
}, TOTAL_TIMEOUT);

main()
  .catch((e) => errors.push(e.message ?? String(e)))
  .finally(async () => {
    clearTimeout(watchdog);
    await browser?.close().catch(() => undefined);
    console.log(`\n${shots.length} screenshots in ${OUT}`);
    if (errors.length) {
      console.error(`\n${errors.length} problem(s):\n- ${errors.join('\n- ')}`);
      process.exitCode = 1;
    } else console.log('flow OK, no console errors');
  });
