/**
 * Platform bridge for the Windows app (Tauri 2). Every call into the Rust
 * backend goes through here, so the React UI never imports Tauri directly.
 * When the renderer runs in a plain browser (vite dev / tests without Tauri)
 * it falls back to localStorage + fetch.
 */
import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { NowPlaying } from '@lyrix/shared';

export type WindowMaterial = 'mica' | 'acrylic' | 'none';

export interface HttpResult {
  status: number;
  data: unknown;
}

/** A local audio file opened from disk, with its tags. */
export interface LocalAudioFile {
  path: string;
  fileName: string;
  /** Streamable URL (Tauri asset protocol). */
  src: string;
  title: string;
  artist: string;
  album?: string | null;
  durationMs?: number | null;
  pictureDataUrl?: string | null;
  syncedLrc?: string | null;
  plainLyrics?: string | null;
}

export interface AppInfo {
  version: string;
  fixtures: boolean;
  platform: string;
  supportsMaterial: boolean;
  dataDir: string;
  tauri: string;
}

export interface HostStatus {
  running: boolean;
  port: number;
  urls: string[];
  localUrl?: string | null;
  error?: string | null;
}

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'oga', 'opus', 'webm'];

export const isNative = isTauri();

type Unlisten = () => void;

/** Subscribe to an async Tauri listener and return a sync disposer. */
function subscribe(start: () => Promise<Unlisten>): Unlisten {
  let un: Unlisten | null = null;
  let disposed = false;
  start()
    .then((fn) => (disposed ? fn() : (un = fn)))
    .catch(() => undefined);
  return () => {
    disposed = true;
    un?.();
  };
}

const appWindow = isNative ? getCurrentWindow() : null;

export const bridge = {
  window: {
    minimize: () => void appWindow?.minimize(),
    toggleMaximize: () => void appWindow?.toggleMaximize(),
    close: () => (appWindow ? void appWindow.close() : window.close()),
    show: async () => {
      if (!appWindow) return;
      await appWindow.show();
      await appWindow.setFocus();
    },
    isMaximized: async () => (appWindow ? appWindow.isMaximized() : false),
    onMaximizedChange(cb: (maximized: boolean) => void): Unlisten {
      if (!appWindow) return () => undefined;
      return subscribe(() => appWindow.onResized(() => void appWindow.isMaximized().then(cb)));
    },
    onFocusChange(cb: (focused: boolean) => void): Unlisten {
      if (!appWindow) return () => undefined;
      return subscribe(() => appWindow.onFocusChanged(({ payload }) => cb(payload)));
    },
  },

  storage: {
    getItem: (key: string): Promise<string | null> =>
      isNative ? invoke<string | null>('storage_get', { key }) : Promise.resolve(localStorage.getItem(key)),
    setItem: (key: string, value: string): Promise<void> =>
      isNative ? invoke('storage_set', { key, value }) : Promise.resolve(localStorage.setItem(key, value)),
    removeItem: (key: string): Promise<void> =>
      isNative ? invoke('storage_remove', { key }) : Promise.resolve(localStorage.removeItem(key)),
  },

  http: {
    async getJson(url: string, headers?: Record<string, string>): Promise<HttpResult> {
      if (isNative) return invoke<HttpResult>('http_get_json', { url, headers: headers ?? null });
      try {
        const res = await fetch(url, { headers });
        const text = await res.text();
        return { status: res.status, data: text ? JSON.parse(text) : null };
      } catch {
        return { status: 0, data: null };
      }
    },
  },

  media: {
    async pickAudioFile(): Promise<string | null> {
      if (!isNative) return null;
      const picked = await openDialog({
        title: 'Open an audio file',
        multiple: false,
        directory: false,
        filters: [
          { name: 'Audio', extensions: AUDIO_EXTENSIONS },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      return typeof picked === 'string' ? picked : null;
    },
    async readAudioFile(path: string): Promise<LocalAudioFile | null> {
      if (!isNative) return null;
      const file = await invoke<Omit<LocalAudioFile, 'src'>>('read_audio_file', { path });
      return { ...file, src: convertFileSrc(file.path) };
    },
    isAudioPath: (path: string) => AUDIO_EXTENSIONS.includes(path.split('.').pop()?.toLowerCase() ?? ''),
    /** OS file drag & drop (Explorer → window). */
    onDragDrop(handlers: { hover: (over: boolean) => void; drop: (paths: string[]) => void }): Unlisten {
      if (!isNative) return () => undefined;
      return subscribe(() =>
        getCurrentWebview().onDragDropEvent(({ payload }) => {
          if (payload.type === 'enter') handlers.hover(payload.paths.some((p) => bridge.media.isAudioPath(p)));
          else if (payload.type === 'leave') handlers.hover(false);
          else if (payload.type === 'drop') {
            handlers.hover(false);
            handlers.drop(payload.paths);
          }
        }),
      );
    },
    /** Files passed on the command line ("Open with" / second instance). */
    takeLaunchFiles: (): Promise<string[]> => (isNative ? invoke<string[]>('take_launch_files') : Promise.resolve([])),
    onOpenFile(cb: (path: string) => void): Unlisten {
      if (!isNative) return () => undefined;
      return subscribe(() => listen<string>('open-file', ({ payload }) => cb(payload)));
    },
  },

  taskbar: {
    /** Progress on the taskbar button (0..1), or null to hide it. */
    setProgress(progress: number | null, paused: boolean) {
      if (isNative) void invoke('set_taskbar_progress', { progress, paused }).catch(() => undefined);
    },
  },

  app: {
    async info(): Promise<AppInfo> {
      if (isNative) return invoke<AppInfo>('app_info');
      return {
        version: __APP_VERSION__,
        fixtures: new URLSearchParams(location.search).has('fixtures'),
        platform: 'browser',
        supportsMaterial: false,
        dataDir: '(browser storage)',
        tauri: '-',
      };
    },
    setWindowMaterial(material: WindowMaterial, theme: 'dark' | 'light') {
      if (isNative) void invoke('set_window_material', { material, theme }).catch(() => undefined);
    },
    setCloseToTray(enabled: boolean) {
      if (isNative) void invoke('set_close_to_tray', { enabled }).catch(() => undefined);
    },
    openExternal(url: string) {
      if (!/^https?:\/\//i.test(url)) return;
      if (isNative) void openUrl(url).catch(() => undefined);
      else window.open(url, '_blank', 'noopener');
    },
  },

  /** What Spotify / a browser / another player is playing (Windows media controls). */
  nowPlaying: {
    get: (): Promise<NowPlaying | null> => (isNative ? invoke<NowPlaying | null>('now_playing') : Promise.resolve(null)),
    control: (action: 'play_pause' | 'next' | 'previous'): Promise<boolean> =>
      isNative ? invoke<boolean>('now_playing_control', { action }) : Promise.resolve(false),
  },

  syncHost: {
    status: (): Promise<HostStatus> =>
      isNative ? invoke<HostStatus>('sync_host_status') : Promise.resolve({ running: false, port: 8787, urls: [] }),
    start: (port?: number): Promise<HostStatus> =>
      isNative ? invoke<HostStatus>('sync_host_start', { port: port ?? null }) : Promise.reject(new Error('Only available in the desktop app')),
    stop: (): Promise<HostStatus> =>
      isNative ? invoke<HostStatus>('sync_host_stop') : Promise.resolve({ running: false, port: 8787, urls: [] }),
  },
};

/** Desktop-only preferences (read by the Rust backend at startup). */
export const DESKTOP_PREFS_KEY = 'lyrix.desktop.v1';
export interface DesktopPrefs {
  hostSync: boolean;
  hostPort: number;
}
export async function loadDesktopPrefs(): Promise<DesktopPrefs> {
  try {
    const raw = await bridge.storage.getItem(DESKTOP_PREFS_KEY);
    const v = raw ? (JSON.parse(raw) as Partial<DesktopPrefs>) : {};
    return { hostSync: Boolean(v.hostSync), hostPort: typeof v.hostPort === 'number' ? v.hostPort : 8787 };
  } catch {
    return { hostSync: false, hostPort: 8787 };
  }
}
export function saveDesktopPrefs(prefs: DesktopPrefs) {
  return bridge.storage.setItem(DESKTOP_PREFS_KEY, JSON.stringify(prefs));
}
