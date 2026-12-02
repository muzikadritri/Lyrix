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
 * Full songs use the fixtures-mode stand-in for YouTube's player (the
 * renderer swaps it in when app_info says fixtures: true), and "now
 * playing" in Spotify is simulated here the same way the Rust backend
 * simulates it with LYRIX_FIXTURES=1 (it starts once the test asks).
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
  // Simulated Spotify session (same songs as src-tauri/src/nowplaying.rs).
  const NP_SONGS = [
    ['Neon Harbor', 'The Midnight Static', 'Lights Over Water', 214_000],
    ['Paper Planets', 'Juniper Vale', 'Kitchen Wall Astronomy', 186_000],
  ];
  let np = null;
  const npPos = (now) => (np.playing ? np.anchorPos + now - np.anchorAt : np.anchorPos);
  const npRead = () => {
    const now = Date.now();
    while (npPos(now) >= NP_SONGS[np.i][3]) {
      np = { ...np, anchorPos: 0, anchorAt: now, i: (np.i + 1) % NP_SONGS.length };
    }
    const [title, artist, album, durationMs] = NP_SONGS[np.i];
    return { app: 'Spotify', appId: 'Spotify.exe', title, artist, album, durationMs, positionMs: npPos(now), sampledAt: now, playing: np.playing };
  };
  window.__startNowPlaying = () => {
    np = { i: 0, anchorPos: 38_000, anchorAt: Date.now(), playing: true };
  };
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
        case 'now_playing':
          return np ? npRead() : null;
        case 'now_playing_control': {
          if (!np) return false;
          const now = Date.now();
          npRead();
          if (args.action === 'play_pause') np = { ...np, anchorPos: npPos(now), anchorAt: now, playing: !np.playing };
          else np = { ...np, anchorPos: 0, anchorAt: now, i: (np.i + (args.action === 'next' ? 1 : NP_SONGS.length - 1)) % NP_SONGS.length };
          return true;
        }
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
let failPage = null;

/** Run one named step; a failure says which step broke and why. */
async function step(name, fn) {
  current = name;
  const t0 = Date.now();
  try {
    await fn();
  } catch (e) {
    await failPage?.screenshot({ path: join(OUT, `FAILED-${name.replace(/\W+/g, '-')}.png`) }).catch(() => undefined);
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
  failPage = page;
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

  /** The YouTube player must be ≥200×200 and nothing may cover it. */
  const checkVideoVisible = (label) =>
    step(`video visible and uncovered (${label})`, async () => {
      await page.waitForFunction(() => {
        const h = document.querySelector('[data-testid="video-host"]');
        return h && ['slot', 'mini'].includes(h.dataset.layout) && h.querySelector('[data-testid="fake-youtube"]');
      });
      await page.waitForTimeout(500); // let springs settle
      const r = await page.evaluate(() => {
        const host = document.querySelector('[data-testid="video-host"]');
        const video = host.querySelector('.video-frame').getBoundingClientRect();
        const pts = [
          [video.left + video.width / 2, video.top + video.height / 2],
          [video.left + 12, video.top + 12],
          [video.right - 12, video.top + 12],
          [video.left + 12, video.bottom - 12],
          [video.right - 12, video.bottom - 12],
        ];
        const covered = pts
          .map(([x, y]) => ({ x: Math.round(x), y: Math.round(y), el: document.elementFromPoint(x, y) }))
          .filter((p) => !host.contains(p.el))
          .map((p) => `(${p.x},${p.y}) ${p.el ? `${p.el.tagName.toLowerCase()}.${[...p.el.classList].join('.')}` : 'outside the window'}`);
        return { layout: host.dataset.layout, w: Math.round(video.width), h: Math.round(video.height), covered };
      });
      if (r.w < 200 || r.h < 200) throw new Error(`video is ${r.w}×${r.h} (${r.layout}), smaller than 200×200`);
      if (r.covered.length) throw new Error(`${r.covered.length} of 5 probe points on the video are covered (${r.layout}): ${r.covered.join('; ')}`);
      console.log(`video ${r.layout} ${r.w}×${r.h}, uncovered`);
    });
  const fakeVideoTime = () => page.locator('.fake-yt-time').innerText();
  const activeIndex = () =>
    page.evaluate(() => [...document.querySelectorAll('[data-testid="lyric-line"]')].findIndex((l) => l.dataset.active === 'true'));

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

  await step('open lyrics with ArrowDown + Enter: full song on YouTube', async () => {
    await tid('search-input').press('ArrowDown');
    await tid('search-input').press('Enter');
    await tid('lyrics-view').waitFor();
    await page.locator('[data-testid="lyrics-view"][data-source="youtube"]').waitFor();
    await tid('fake-youtube').waitFor();
    await page.locator('[data-testid="play-toggle"][aria-label^="Pause"]').waitFor(); // autoplay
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
  await step('video clock drives the lyrics', async () => {
    const a = await activeIndex();
    const t1 = await fakeVideoTime();
    await page.waitForTimeout(2600);
    const t2 = await fakeVideoTime();
    if (t1 === t2) throw new Error(`video clock did not move (${t1})`);
    // Line 8 was clicked: the video now plays from there and the lines follow.
    await page.waitForFunction((from) => {
      const lines = [...document.querySelectorAll('[data-testid="lyric-line"]')];
      return lines.findIndex((l) => l.dataset.active === 'true') > from;
    }, a, { timeout: 9000 });
    console.log(`video ${t1} → ${t2}, active line advanced from ${a} to ${await activeIndex()}`);
  });
  await checkVideoVisible('lyrics view');
  await step('favorite from the lyrics view', () => tid('lyrics-view').getByRole('button', { name: 'Add to Favorites' }).click());
  await shot('03-lyrics-neon-harbor');

  await step('YouTube menu: find another video', async () => {
    const before = await page.locator('.fake-yt-titles b').innerText();
    await tid('youtube-badge').click();
    await page.getByRole('menuitem', { name: 'Find another video' }).click();
    await page.waitForFunction((t) => document.querySelector('.fake-yt-titles b')?.textContent !== t, before);
    const after = await page.locator('.fake-yt-titles b').innerText();
    console.log(`video "${before}" → "${after}"`);
    await page.locator('[data-testid="play-toggle"][aria-label^="Pause"]').waitFor();
  });
  await step('"Use a YouTube link…" dialog sits beside the video', async () => {
    await tid('youtube-badge').click();
    await page.getByRole('menuitem', { name: 'Use a YouTube link…' }).click();
    await tid('youtube-link-input').fill('https://youtu.be/LyrixTopic1?si=share');
  });
  await checkVideoVisible('with a dialog open');
  await shot('03b-youtube-link-dialog');
  await step('play the pasted link', async () => {
    await tid('youtube-link-submit').click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await page.locator('[data-testid="play-toggle"][aria-label^="Pause"]').waitFor();
  });
  await step('"Open in" uses the opener plugin', async () => {
    await tid('open-in').locator('.split-main').click();
    const opened = await page.evaluate(() => window.__ipcLog.filter((c) => c.cmd === 'plugin:opener|open_url').map((c) => c.args.url));
    if (!opened.some((u) => u.startsWith('https://open.spotify.com/search/'))) throw new Error(`expected a Spotify link, opened: ${opened.join(', ') || 'nothing'}`);
    console.log('opened', opened.at(-1));
  });

  await step('new playlist from the lyrics view', async () => {
    await tid('lyrics-view').getByRole('button', { name: 'Add to playlist' }).click();
    await page.getByRole('menuitem', { name: 'New playlist…' }).click();
    await page.getByLabel('Name').fill('Night Drive');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' }).catch(() => undefined);
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached' });
  });
  await step('mini player while browsing', async () => {
    await page.locator('[data-testid="video-host"][data-layout="mini"]').waitFor();
    await page.locator('[data-testid="player-bar"][data-source="youtube"]').waitFor();
  });
  await checkVideoVisible('mini player');
  await shot('03c-mini-player');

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
  await step('closing the mini player stops the song', async () => {
    await tid('mini-close').click();
    await page.locator('[data-testid="video-host"][data-layout="hidden"]').waitFor({ state: 'attached' });
    await page.locator('[data-testid="player-bar"][data-source="clock"]').waitFor();
    if (await tid('fake-youtube').count()) throw new Error('the YouTube player is still in the page');
    const label = await tid('play-toggle').first().getAttribute('aria-label');
    if (!label?.startsWith('Play')) throw new Error(`still playing after closing the video (${label})`);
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
  await step('Settings → Full songs: test the key', async () => {
    await tid('settings-full-songs').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.mouse.wheel(0, -40);
    await tid('youtube-key-test').click();
    await tid('youtube-key-result').waitFor();
    const text = await tid('youtube-key-result').innerText();
    if (!/work/i.test(text)) throw new Error(`key test said: ${text}`);
  });
  await shot('08b-settings-full-songs');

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
  await step('play the full song again from the lyrics view', async () => {
    await tid('full-song-badge').click();
    await page.getByRole('menuitem', { name: 'Play full song' }).click();
    await page.locator('[data-testid="lyrics-view"][data-source="youtube"]').waitFor();
  });
  await checkVideoVisible('960×720 lyrics');
  await shot('11b-narrow-960-video');
  await step('smallest window (940×620)', () => page.setViewportSize({ width: 940, height: 620 }));
  await checkVideoVisible('940×620 lyrics');
  await step('close lyrics with Esc, then the mini player', async () => {
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached' });
  });
  await checkVideoVisible('940×620 mini player');
  await step('stop the video', async () => {
    await tid('mini-close').click();
    await page.locator('[data-testid="video-host"][data-layout="hidden"]').waitFor({ state: 'attached' });
  });

  await step('light theme search', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ colorScheme: 'light' });
    await tid('nav-search').click();
    await tid('search-input').fill('signal');
    await tid('top-result').waitFor();
  });
  await shot('12-light-search');

  await step('Spotify starts playing while Lyrix is idle', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.getByRole('button', { name: 'Close player' }).click();
    await page.evaluate(() => window.__startNowPlaying());
    await tid('nav-home').click();
    await tid('now-playing-card').waitFor();
    await page.locator('[data-testid="player-bar"][data-source="external-idle"]').waitFor();
    await tid('now-playing-chip').waitFor();
    await page.waitForTimeout(600);
  });
  await shot('13-home-now-playing');
  await step('follow Spotify in the lyrics view', async () => {
    await tid('now-playing-card').click();
    await page.locator('[data-testid="lyrics-view"][data-source="external"]').waitFor();
    await tid('follow-badge').waitFor();
    await page.getByText('Streetlights hum a borrowed tune').first().waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="lyric-line"][data-active="true"]'));
    const a = await activeIndex();
    await page.waitForFunction((from) => {
      const lines = [...document.querySelectorAll('[data-testid="lyric-line"]')];
      return lines.findIndex((l) => l.dataset.active === 'true') > from;
    }, a, { timeout: 9000 });
    console.log(`following Spotify: active line ${a} → ${await activeIndex()}`);
    await page.waitForTimeout(500);
  });
  await shot('14-lyrics-follow-spotify');
  await step('skip in Spotify from Lyrix: the next song follows', async () => {
    await tid('lyrics-view').getByRole('button', { name: 'Next in Spotify' }).click();
    await tid('lyrics-view').locator('.lv-title', { hasText: 'Paper Planets' }).waitFor();
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached' });
    await page.locator('[data-testid="player-bar"][data-source="external"]').waitFor();
  });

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
