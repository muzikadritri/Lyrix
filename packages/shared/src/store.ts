import { emptyLibrary, hydrateLibrary } from './library';
import type { LibraryState, Session, Settings } from './types';

export type Listener<T> = (state: T, prev: T) => void;

export interface Store<T> {
  getState(): T;
  setState(update: T | ((prev: T) => T)): void;
  subscribe(listener: Listener<T>): () => void;
}

/** Tiny observable store, compatible with React's useSyncExternalStore. */
export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<Listener<T>>();
  return {
    getState: () => state,
    setState(update) {
      const next = typeof update === 'function' ? (update as (p: T) => T)(state) : update;
      if (Object.is(next, state)) return;
      const prev = state;
      state = next;
      for (const l of listeners) l(state, prev);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Async key/value persistence (localStorage-like). */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const STORAGE_KEYS = {
  library: 'lyrix.library.v1',
  settings: 'lyrix.settings.v1',
  session: 'lyrix.session.v1',
  youtube: 'lyrix.youtube.v1',
} as const;

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  lyricSize: 'medium',
  autoScroll: true,
  karaokeFill: true,
  lyricOffsetMs: 0,
  country: 'US',
  syncServerUrl: '',
  haptics: true,
  windowMaterial: 'mica',
  minimizeToTray: false,
  youtubeApiKey: '',
  fullSongs: true,
  openIn: 'spotify',
  followNowPlaying: true,
};

export function hydrateSettings(raw: unknown, defaults: Settings = DEFAULT_SETTINGS): Settings {
  if (!raw || typeof raw !== 'object') return { ...defaults };
  const merged = { ...defaults, ...(raw as Partial<Settings>) };
  // Guard enum-ish fields against stale or corrupted values.
  if (!['system', 'dark', 'light'].includes(merged.theme)) merged.theme = defaults.theme;
  if (!['small', 'medium', 'large'].includes(merged.lyricSize)) merged.lyricSize = defaults.lyricSize;
  if (!['mica', 'acrylic', 'none'].includes(merged.windowMaterial)) merged.windowMaterial = defaults.windowMaterial;
  if (typeof merged.lyricOffsetMs !== 'number' || !Number.isFinite(merged.lyricOffsetMs)) merged.lyricOffsetMs = 0;
  if (typeof merged.country !== 'string' || !/^[A-Za-z]{2}$/.test(merged.country)) merged.country = defaults.country;
  if (!['spotify', 'youtubeMusic', 'youtube', 'appleMusic'].includes(merged.openIn)) merged.openIn = defaults.openIn;
  if (typeof merged.youtubeApiKey !== 'string') merged.youtubeApiKey = '';
  else merged.youtubeApiKey = merged.youtubeApiKey.trim();
  for (const k of ['fullSongs', 'followNowPlaying', 'autoScroll', 'karaokeFill', 'haptics', 'minimizeToTray'] as const) {
    if (typeof merged[k] !== 'boolean') merged[k] = defaults[k];
  }
  return merged;
}

export function hydrateSession(raw: unknown): Session | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<Session>;
  if (typeof s.token !== 'string' || typeof s.serverUrl !== 'string' || !s.user || typeof s.user.id !== 'string') return null;
  return s as Session;
}

/**
 * Load a store from storage and write it back (debounced) whenever it
 * changes. Returns once the persisted value has been applied.
 */
export async function persistStore<T>(
  store: Store<T>,
  storage: KeyValueStorage,
  key: string,
  hydrate: (raw: unknown) => T,
  debounceMs = 250,
): Promise<{ flush: () => Promise<void>; dispose: () => void }> {
  try {
    const raw = await storage.getItem(key);
    if (raw) store.setState(hydrate(JSON.parse(raw)));
  } catch {
    // Corrupt or unreadable — keep defaults.
  }
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending = false;
  const write = async () => {
    timer = null;
    pending = false;
    const value = store.getState();
    if (value === null || value === undefined) await storage.removeItem(key);
    else await storage.setItem(key, JSON.stringify(value));
  };
  const unsubscribe = store.subscribe(() => {
    pending = true;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void write(), debounceMs);
  });
  return {
    flush: async () => {
      if (timer) clearTimeout(timer);
      if (pending) await write();
    },
    dispose: () => {
      if (timer) clearTimeout(timer);
      unsubscribe();
    },
  };
}

export function createLibraryStore(initial: LibraryState = emptyLibrary()): Store<LibraryState> {
  return createStore(initial);
}

export { hydrateLibrary };
