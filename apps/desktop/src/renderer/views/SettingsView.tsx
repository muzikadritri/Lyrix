import { formatRelative, musicServices, MUSIC_SERVICES, type MusicService, type Settings } from '@lyrix/shared';
import { useStore, useSyncStatus } from '@lyrix/shared/react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Kbd, Segmented, Spinner, Switch } from '../components/Controls';
import { ArrowUpRight, Check, CircleX, Cloud, Copy, Eye, EyeOff, Monitor, Moon, Sun, YouTubeMark } from '../components/Icons';
import { ConfirmDialog } from '../components/Overlays';
import { bridge, isNative, loadDesktopPrefs, saveDesktopPrefs, type AppInfo, type HostStatus } from '../lib/bridge';
import { core } from '../lib/core';
import { nav } from '../lib/nav';
import { toast } from '../lib/toast';

const COUNTRIES: [string, string][] = [
  ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['DE', 'Germany'], ['FR', 'France'],
  ['ES', 'Spain'], ['IT', 'Italy'], ['NL', 'Netherlands'], ['SE', 'Sweden'], ['CH', 'Switzerland'], ['AT', 'Austria'],
  ['AL', 'Albania'], ['XK', 'Kosovo'], ['BR', 'Brazil'], ['MX', 'Mexico'], ['JP', 'Japan'], ['KR', 'South Korea'], ['IN', 'India'],
];

function Row({ title, description, children, testId }: { title: string; description?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="setting-row" data-testid={testId}>
      <div className="setting-text">
        <span className="setting-title">{title}</span>
        {description && <span className="setting-desc">{description}</span>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <h2>{title}</h2>
      <div className="settings-card">{children}</div>
    </section>
  );
}

function OffsetStepper() {
  const offset = useStore(core.settings, (s) => s.lyricOffsetMs);
  const set = (v: number) => core.updateSettings({ lyricOffsetMs: Math.max(-10_000, Math.min(10_000, v)) });
  return (
    <div className="stepper">
      <button onClick={() => set(offset - 250)} aria-label="Earlier">
        −
      </button>
      <span>{offset === 0 ? '0.00 s' : `${offset > 0 ? '+' : '−'}${(Math.abs(offset) / 1000).toFixed(2)} s`}</span>
      <button onClick={() => set(offset + 250)} aria-label="Later">
        +
      </button>
    </div>
  );
}

const KEY_STEPS: { text: ReactNode; link?: { label: string; url: string } }[] = [
  {
    text: (
      <>
        Open the <strong>Google Cloud console</strong> and create a project (any name). It's free and needs no billing.
      </>
    ),
    link: { label: 'New project', url: 'https://console.cloud.google.com/projectcreate' },
  },
  {
    text: (
      <>
        Enable <strong>YouTube Data API v3</strong> for that project.
      </>
    ),
    link: { label: 'Open the API', url: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' },
  },
  {
    text: (
      <>
        Go to <strong>Credentials → Create credentials → API key</strong> and copy the key.
      </>
    ),
    link: { label: 'Credentials', url: 'https://console.cloud.google.com/apis/credentials' },
  },
  {
    text: (
      <>
        Paste it above and press <strong>Test</strong>. Optional: restrict the key to “YouTube Data API v3”.
      </>
    ),
    link: { label: 'Google’s guide', url: 'https://developers.google.com/youtube/v3/getting-started' },
  },
];

function YouTubeKeyField() {
  const saved = useStore(core.settings, (s) => s.youtubeApiKey);
  const [show, setShow] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      const r = await core.testYouTubeKey(saved.trim());
      setResult(r);
      if (r.ok) {
        core.updateSettings({ fullSongs: true });
        toast('Your key works. Full songs are on.', { tone: 'success' });
      }
    } finally {
      setTesting(false);
    }
  };

  const builtIn = core.builtInYouTubeKey.length > 0;
  const description = saved
    ? 'Saved on this PC only. Lyrix uses it to find the official video for each song.'
    : builtIn
      ? 'Optional. Full songs already work with Lyrix’s built-in key, which everyone shares. Your own free key gives you your own daily quota.'
      : 'Needed to find songs automatically. Pasting a YouTube link always works without one.';

  return (
    <>
      <Row title="YouTube API key" description={description} testId="setting-youtube-key">
        <div className="key-field">
          <span className="field-control">
            <input
              type={show ? 'text' : 'password'}
              value={saved}
              placeholder={builtIn ? 'Built-in key in use' : 'Paste your key'}
              spellCheck={false}
              autoComplete="off"
              aria-label="YouTube API key"
              onChange={(e) => {
                core.updateSettings({ youtubeApiKey: e.target.value.trim() });
                setResult(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && saved && void test()}
              data-testid="youtube-key-input"
            />
            <button className="key-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide key' : 'Show key'} title={show ? 'Hide key' : 'Show key'} data-testid="youtube-key-show">
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </span>
          <Button variant="secondary" onClick={() => void test()} disabled={!saved || testing} data-testid="youtube-key-test">
            {testing ? <Spinner size={14} /> : 'Test'}
          </Button>
        </div>
      </Row>
      {result && (
        <div className={`setting-note ${result.ok ? 'is-ok' : 'is-warn'}`} data-testid="youtube-key-result">
          {result.ok ? <Check size={15} /> : <CircleX size={15} />} {result.message}
        </div>
      )}
      <div className="key-steps" data-testid="youtube-key-steps">
        <p className="key-steps-title">{builtIn ? 'Your own free key (optional), in about two minutes' : 'Get a free key in about two minutes'}</p>
        <ol>
          {KEY_STEPS.map((step, i) => (
            <li key={i}>
              <span className="key-step-n">{i + 1}</span>
              <span className="key-step-text">{step.text}</span>
              {step.link && (
                <button className="link-btn" onClick={() => bridge.app.openExternal(step.link!.url)}>
                  {step.link.label} <ArrowUpRight size={13} />
                </button>
              )}
            </li>
          ))}
        </ol>
        <p className="setting-desc">The free quota covers about 100 new songs a day. Songs Lyrix has found once are remembered, so playing them again costs nothing.</p>
      </div>
    </>
  );
}

function HostSyncSection() {
  const [status, setStatus] = useState<HostStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const session = useStore(core.session);

  useEffect(() => {
    void bridge.syncHost.status().then(setStatus).catch(() => setStatus({ running: false, port: 8787, urls: [] }));
  }, []);

  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      const prefs = await loadDesktopPrefs();
      const next = on ? await bridge.syncHost.start(prefs.hostPort) : await bridge.syncHost.stop();
      setStatus(next);
      await saveDesktopPrefs({ ...prefs, hostSync: on });
      if (on) toast('This PC is now hosting sync', { tone: 'success' });
    } catch (err) {
      toast(typeof err === 'string' ? err : err instanceof Error ? err.message : 'Could not start the sync server', { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const copy = (url: string) => {
    void navigator.clipboard?.writeText(url).then(
      () => toast('Address copied', { tone: 'success' }),
      () => toast(url),
    );
  };

  const useThisPc = () => {
    if (!status?.localUrl) return;
    core.updateSettings({ syncServerUrl: status.localUrl });
    nav.push({ name: 'account' });
  };

  return (
    <>
      <Row
        title="Host sync on this PC"
        description="Runs a private Lyrix sync server inside this app. Your iPhone can sign in to it over Wi-Fi — free, no cloud account needed."
        testId="setting-host-sync"
      >
        {busy ? <Spinner /> : <Switch label="Host sync on this PC" checked={Boolean(status?.running)} disabled={!isNative} onChange={(v) => void toggle(v)} />}
      </Row>
      {status?.error && !status.running && <div className="setting-note is-warn">{status.error}</div>}
      {status?.running && (
        <div className="host-panel">
          <p>On your iPhone, open Lyrix → Account and use one of these server addresses (same Wi-Fi network):</p>
          <div className="host-urls">
            {status.urls.length === 0 && <span className="setting-desc">No network connection found — only this PC can connect.</span>}
            {status.urls.map((u) => (
              <button key={u} className="host-url" onClick={() => copy(u)} title="Copy">
                <code>{u}</code>
                <Copy size={14} />
              </button>
            ))}
          </div>
          {!session && (
            <Button size="sm" variant="primary" icon={<Cloud size={15} />} onClick={useThisPc}>
              Create my account on this PC
            </Button>
          )}
          <p className="setting-desc">Windows may ask once to allow Lyrix through the firewall on private networks — allow it so your phone can connect.</p>
        </div>
      )}
    </>
  );
}

export function SettingsView() {
  const settings = useStore(core.settings);
  const session = useStore(core.session);
  const status = useSyncStatus(core.sync);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const set = (patch: Partial<Settings>) => core.updateSettings(patch);

  useEffect(() => {
    void bridge.app.info().then(setInfo);
  }, []);

  return (
    <div className="page settings" data-testid="view-settings">
      <header className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="page-sub">Saved on this PC{session ? ' · favorites and playlists sync to your account' : ''}.</p>
        </div>
      </header>

      <Group title="Appearance">
        <Row title="Theme" description="Follow Windows or pick a look.">
          <Segmented
            label="Theme"
            value={settings.theme}
            onChange={(theme) => set({ theme })}
            options={[
              { value: 'system', label: 'System', icon: <Monitor size={15} /> },
              { value: 'dark', label: 'Dark', icon: <Moon size={15} /> },
              { value: 'light', label: 'Light', icon: <Sun size={15} /> },
            ]}
          />
        </Row>
        <Row
          title="Window material"
          description={info?.supportsMaterial ? 'Let your desktop wallpaper tint the window, like Windows 11 apps.' : 'Mica and Acrylic need Windows 11.'}
        >
          <Segmented
            label="Window material"
            value={settings.windowMaterial}
            disabled={!info?.supportsMaterial}
            onChange={(windowMaterial) => set({ windowMaterial })}
            options={[
              { value: 'mica', label: 'Mica' },
              { value: 'acrylic', label: 'Acrylic' },
              { value: 'none', label: 'Solid' },
            ]}
          />
        </Row>
      </Group>

      <Group title="Lyrics">
        <Row title="Text size">
          <Segmented
            label="Lyrics text size"
            value={settings.lyricSize}
            onChange={(lyricSize) => set({ lyricSize })}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'medium', label: 'Medium' },
              { value: 'large', label: 'Large' },
            ]}
          />
        </Row>
        <Row title="Follow the singer" description="Keep the current line centred while the song plays.">
          <Switch label="Follow the singer" checked={settings.autoScroll} onChange={(autoScroll) => set({ autoScroll })} />
        </Row>
        <Row title="Karaoke fill" description="Sweep colour across the line being sung.">
          <Switch label="Karaoke fill" checked={settings.karaokeFill} onChange={(karaokeFill) => set({ karaokeFill })} />
        </Row>
        <Row title="Timing offset" description="Nudge if lyrics run ahead of or behind your music.">
          <OffsetStepper />
        </Row>
      </Group>

      <section className="settings-group" data-testid="settings-full-songs">
        <h2>
          Full songs <YouTubeMark size={18} />
        </h2>
        <div className="settings-card">
          <Row
            title="Play full songs from YouTube"
            description="Plays the whole song in YouTube’s official player, with the lyrics in sync. The video stays on screen while it plays."
            testId="setting-full-songs"
          >
            <Switch label="Play full songs from YouTube" checked={settings.fullSongs} onChange={(fullSongs) => set({ fullSongs })} />
          </Row>
          <YouTubeKeyField />
          <Row title="Open songs in" description="Where “Open in” sends a song: the lyrics view, and every song’s menu." testId="setting-open-in">
            <select className="select" value={settings.openIn} onChange={(e) => set({ openIn: e.target.value as MusicService })} aria-label="Open songs in">
              {MUSIC_SERVICES.map((s) => (
                <option key={s} value={s}>
                  {musicServices[s].name}
                </option>
              ))}
            </select>
          </Row>
        </div>
      </section>

      <Group title="Other apps">
        <Row
          title="Lyrics for what's playing"
          description="Show lyrics for songs playing in Spotify, YouTube Music in your browser and other players, using Windows media controls. Works with free Spotify accounts."
          testId="setting-follow-now-playing"
        >
          <Switch label="Lyrics for what's playing" checked={settings.followNowPlaying} onChange={(followNowPlaying) => set({ followNowPlaying })} />
        </Row>
      </Group>

      <Group title="Music">
        <Row title="Store region" description="Used for search results and the Top Songs chart.">
          <select className="select" value={settings.country} onChange={(e) => set({ country: e.target.value })} aria-label="Store region">
            {COUNTRIES.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </select>
        </Row>
      </Group>

      <Group title="Account & sync">
        <Row
          title={session ? session.user.displayName : 'Not signed in'}
          description={
            session
              ? `${session.user.email} · ${status.state === 'syncing' ? 'syncing…' : status.state === 'error' ? status.message : `synced ${formatRelative(status.state === 'idle' ? status.lastSyncedAt : null)}`}`
              : 'Sign in to keep favorites and playlists in sync with your iPhone.'
          }
        >
          <Button variant={session ? 'secondary' : 'primary'} onClick={() => nav.push({ name: 'account' })} data-testid="settings-account">
            {session ? 'Manage' : 'Sign in'}
          </Button>
        </Row>
        <HostSyncSection />
      </Group>

      <Group title="Windows">
        <Row title="Keep running in the tray" description="Closing the window hides Lyrix to the notification area. Quit from the tray icon.">
          <Switch label="Keep running in the tray" checked={settings.minimizeToTray} onChange={(minimizeToTray) => set({ minimizeToTray })} />
        </Row>
      </Group>

      <Group title="Data">
        <Row title="Recently viewed" description="The songs shown under “Pick up where you left off”.">
          <Button
            variant="secondary"
            onClick={() => {
              core.clearRecents();
              toast('History cleared', { tone: 'success' });
            }}
          >
            Clear history
          </Button>
        </Row>
        <Row title="Reset settings" description="Restore defaults. Your favorites, playlists and YouTube key are kept.">
          <Button variant="ghost" onClick={() => setConfirmReset(true)}>
            Reset
          </Button>
        </Row>
      </Group>

      <Group title="About">
        <Row title={`Lyrix ${info?.version ?? ''}`} description="Lyrics via LRCLIB · Search and charts via the Apple iTunes Search API · Full songs via YouTube’s embedded player.">
          <span className="setting-badge">
            <Check size={14} /> Up to date
          </span>
        </Row>
        <Row title="Keyboard shortcuts">
          <div className="shortcuts">
            <span>
              <Kbd>Space</Kbd> Play / pause
            </span>
            <span>
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd> Search
            </span>
            <span>
              <Kbd>Ctrl</Kbd>
              <Kbd>L</Kbd> Lyrics
            </span>
            <span>
              <Kbd>Ctrl</Kbd>
              <Kbd>O</Kbd> Open file
            </span>
            <span>
              <Kbd>Alt</Kbd>
              <Kbd>←</Kbd> Back
            </span>
            <span>
              <Kbd>←</Kbd>
              <Kbd>→</Kbd> Seek 5 s
            </span>
          </div>
        </Row>
        {info && (
          <Row title="Diagnostics" description={`Tauri ${info.tauri} · ${info.platform}${info.fixtures ? ' · demo data' : ''}`}>
            <code className="path" title={info.dataDir}>
              {info.dataDir}
            </code>
          </Row>
        )}
      </Group>

      <ConfirmDialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset all settings?"
        description="Theme, lyrics and window preferences go back to their defaults."
        confirmLabel="Reset settings"
        onConfirm={() => {
          const youtubeApiKey = core.settings.getState().youtubeApiKey;
          core.resetSettings();
          if (youtubeApiKey) core.updateSettings({ youtubeApiKey });
          toast('Settings reset');
        }}
      />
    </div>
  );
}
