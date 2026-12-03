// UI smoke test for the packaged Windows app (Tauri + WebView2), run in CI
// after the silent install:
//   node scripts/desktop-smoke-test.mjs <path-to-Lyrix.exe> <screenshot-dir>
// Launches the real app with offline fixtures (LYRIX_FIXTURES=1) and WebView2
// remote debugging, attaches Playwright over CDP, walks the main flows and
// saves screenshots. Exits non-zero on failure or page errors.
// In fixtures mode the full-song player is a stand-in for YouTube's embedded
// player (no network) and the Rust backend simulates Spotify playing
// "Neon Harbor", so both the YouTube and the now-playing paths run here.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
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
    // Lyrix opens the DevTools port itself in fixtures mode; the WebView2
    // variable is a second route in case the app's own setting is ignored.
    LYRIX_REMOTE_DEBUGGING_PORT: String(port),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
  stdio: 'inherit',
});
app.on('exit', (code) => console.log(`app exited with ${code}`));

let exited = null;
app.on('exit', (code) => (exited = code));

/** What's running, for when attaching fails (Windows only). */
function diagnostics() {
  if (process.platform !== 'win32') return;
  const ps = (cmd) => {
    try {
      console.log(execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 30_000 }));
    } catch (err) {
      console.log(`(diagnostics failed: ${err.message})`);
    }
  };
  console.log('::group::Diagnostics: Lyrix and WebView2 processes');
  ps("Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'Lyrix|msedgewebview2' } | Select-Object ProcessId, ParentProcessId, Name, CommandLine | Format-List | Out-String -Width 400");
  ps('Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object LocalPort -eq ' + port + ' | Format-Table | Out-String');
  console.log('::endgroup::');
  // A desktop screenshot, printed like the others.
  const jpg = join(outDir, 'FAILED-desktop.jpg');
  ps(
    `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; ` +
      `$bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($bmp); ` +
      `$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $bmp.Save('${jpg.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg); ` +
      `Write-Output "desktop $($b.Width)x$($b.Height)"`,
  );
  try {
    const b64 = readFileSync(jpg).toString('base64');
    console.log('::group::screenshot-base64 FAILED-desktop.jpg');
    for (let i = 0; i < b64.length; i += 2000) console.log(b64.slice(i, i + 2000));
    console.log('::endgroup::');
  } catch {
    /* no screenshot */
  }
}

async function connect() {
  const started = Date.now();
  const deadline = started + 90_000;
  let lastLog = 0;
  while (Date.now() < deadline) {
    if (exited !== null) throw new Error(`Lyrix exited early with code ${exited}`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) {
        console.log('DevTools endpoint up after', Math.round((Date.now() - started) / 1000), 's:', (await res.json()).Browser);
        return await pw.chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      }
    } catch {
      /* not up yet */
    }
    if (Date.now() - lastLog > 15_000) {
      lastLog = Date.now();
      console.log(`waiting for the WebView2 DevTools port ${port}… (${Math.round((Date.now() - started) / 1000)} s)`);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  diagnostics();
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
  // YouTube's own frames log errors of their own during the real-player probe.
  let probing = false;
  page.on('console', (m) => m.type() === 'error' && !probing && errors.push(m.text()));
  page.on('pageerror', (e) => !probing && errors.push(String(e)));

  // CI artifacts can't always be downloaded, but job logs can be read: each
  // screenshot is also printed as a small JPEG in base64 inside a log group.
  const logShot = async (name) => {
    try {
      const b64 = (await page.screenshot({ type: 'jpeg', quality: 55 })).toString('base64');
      const lines = [`::group::screenshot-base64 ${name}.jpg`];
      for (let i = 0; i < b64.length; i += 2000) lines.push(b64.slice(i, i + 2000));
      lines.push('::endgroup::');
      console.log(lines.join('\n'));
    } catch (err) {
      console.error(`could not log ${name}.jpg:`, err?.message ?? err);
    }
  };
  const shot = async (name) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(outDir, `${name}.png`) });
    console.log('screenshot', name);
    await logShot(name);
  };
  const step = async (name, fn) => {
    try {
      await fn();
      console.log('ok  ', name);
    } catch (err) {
      console.error('FAIL', name, err?.message ?? err);
      const failed = `FAILED-${name.replace(/\W+/g, '-')}`;
      await page.screenshot({ path: join(outDir, `${failed}.png`) }).catch(() => {});
      await logShot(failed);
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
  });

  await step('simulated Spotify session shows on Home (now_playing command)', async () => {
    await tid('now-playing-card').waitFor({ timeout: 15_000 });
    await shot('01-home');
  });

  await step('search (Ctrl+K)', async () => {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('harbor', { delay: 30 });
    await tid('top-result').waitFor({ timeout: 10_000 });
    await page.getByText('The Midnight Static').first().waitFor();
    await shot('02-search');
  });

  await step('open song → full song (YouTube player) + synced lyrics', async () => {
    await tid('top-result').click();
    await tid('lyrics-view').waitFor({ timeout: 15_000 });
    await page.getByText('Streetlights hum a borrowed tune').first().waitFor({ timeout: 15_000 });
    await page.locator('[data-testid="lyrics-view"][data-source="youtube"]').waitFor({ timeout: 15_000 });
    await tid('fake-youtube').waitFor({ timeout: 10_000 });
    const box = await tid('video-host').boundingBox();
    if (!box || box.width < 200 || box.height < 200) throw new Error(`video player is ${box?.width}×${box?.height}, smaller than 200×200`);
    await shot('03-song');
  });

  await step('playback advances the active lyric line', async () => {
    const toggle = tid('play-toggle').first();
    // The full song autoplays; only press play if it hasn't started.
    await page.locator('[data-testid="play-toggle"][aria-label^="Pause"]').first().waitFor({ timeout: 10_000 }).catch(() => undefined);
    if (!/^Pause/.test((await toggle.getAttribute('aria-label')) ?? '')) await toggle.click();
    await page.waitForFunction(
      () => document.querySelector('[data-testid="lyric-line"][data-active="true"]') !== null,
      undefined,
      { timeout: 20_000 },
    );
    const first = await activeLine();
    // Songs can open on an instrumental intro (Neon Harbor's first line is at
    // 0:12.4), so wait for the next line rather than a fixed time.
    await page
      .waitForFunction(
        (f) => [...document.querySelectorAll('[data-testid="lyric-line"]')].findIndex((l) => l.getAttribute('data-active') === 'true') > f,
        first,
        { timeout: 30_000, polling: 250 },
      )
      .catch(() => undefined);
    const later = await activeLine();
    console.log(`active line ${first} → ${later}`);
    if (!(later > first)) throw new Error(`lyrics did not advance within 30 s (${first} → ${later})`);
    await shot('04-lyrics-playing');
  });

  await step('closing lyrics keeps the song in the mini player', async () => {
    await page.keyboard.press('Escape');
    await tid('lyrics-view').waitFor({ state: 'detached', timeout: 10_000 });
    await page.locator('[data-testid="video-host"][data-layout="mini"]').waitFor({ timeout: 10_000 });
    await page.locator('[data-testid="player-bar"][data-source="youtube"]').waitFor({ timeout: 10_000 });
    await shot('05-mini-player');
  });

  await step('settings → Full songs', async () => {
    await page.keyboard.press('Control+Comma');
    await tid('view-settings').waitFor({ timeout: 10_000 });
    await shot('06-settings');
    await tid('settings-full-songs').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await tid('youtube-key-test').click();
    await tid('youtube-key-result').waitFor({ timeout: 10_000 });
    await shot('07-settings-full-songs');
  });

  await step('follow Spotify (simulated) in the lyrics view', async () => {
    await tid('nav-home').click();
    await tid('now-playing-card').click();
    await page.locator('[data-testid="lyrics-view"][data-source="external"]').waitFor({ timeout: 15_000 });
    await page.waitForFunction(() => document.querySelector('[data-testid="lyric-line"][data-active="true"]') !== null, undefined, { timeout: 20_000 });
    if (await tid('fake-youtube').count()) throw new Error('the YouTube player kept running while following Spotify');
    const first = await activeLine();
    await page.waitForTimeout(9_000);
    const later = await activeLine();
    console.log(`following Spotify: active line ${first} → ${later}`);
    if (!(later > first)) throw new Error(`followed lyrics did not advance (${first} → ${later})`);
    await shot('08-follow-spotify');
  });

  // Informational (needs the network, never fails the build): does YouTube's
  // real player load and play from this window's origin? YouTube refuses
  // embeds without a client identity (HTTP Referer) with error 153.
  // Built like YouTubeIframePlayer: our own <iframe> with the referrer policy.
  probing = true;
  try {
    const probe = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const events = [];
          const box = document.createElement('div');
          box.style.cssText = 'position:fixed;right:16px;bottom:96px;width:356px;height:200px;z-index:2147483647;background:#000';
          const iframe = document.createElement('iframe');
          const q = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', iv_load_policy: '3', fs: '0', origin: location.origin, autoplay: '1', mute: '1' });
          iframe.src = `https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?${q}`;
          iframe.referrerPolicy = 'strict-origin-when-cross-origin';
          iframe.allow = 'autoplay; encrypted-media';
          iframe.style.cssText = 'width:100%;height:100%;border:0';
          box.appendChild(iframe);
          document.body.appendChild(box);
          const finish = (r) => resolve({ ...r, events, origin: location.origin });
          const timer = setTimeout(() => finish({ result: 'timeout' }), 45_000);
          const attach = () => {
            const p = new window.YT.Player(iframe, {
              events: {
                onReady: () => {
                  events.push('ready');
                  p.mute();
                  p.playVideo();
                },
                onStateChange: (e) => {
                  events.push(`state ${e.data}`);
                  if (e.data === 1)
                    setTimeout(() => {
                      clearTimeout(timer);
                      finish({ result: 'playing', seconds: p.getCurrentTime() });
                    }, 4000);
                },
                onError: (e) => {
                  clearTimeout(timer);
                  finish({ result: 'error', code: e.data });
                },
              },
            });
          };
          if (window.YT?.Player) attach();
          else {
            const prev = window.onYouTubeIframeAPIReady;
            window.onYouTubeIframeAPIReady = () => {
              prev?.();
              attach();
            };
            const s = document.createElement('script');
            s.src = 'https://www.youtube.com/iframe_api';
            s.onerror = () => {
              clearTimeout(timer);
              finish({ result: 'iframe_api failed to load' });
            };
            document.head.appendChild(s);
          }
        }),
    );
    console.log('real YouTube player from', probe.origin, '→', JSON.stringify(probe));
    if (probe.result !== 'playing') console.log(`::warning::Real YouTube player: ${probe.result}${probe.code ? ` (error ${probe.code})` : ''}`);
    await shot('09-real-youtube');
  } catch (err) {
    console.log('::warning::Real YouTube probe failed:', err?.message ?? err);
  }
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
