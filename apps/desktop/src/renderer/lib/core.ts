import {
  BUILT_IN_YOUTUBE_API_KEY,
  HttpError,
  isAbortError,
  LyrixCore,
  NetworkError,
  type HttpClient,
  type KeyValueStorage,
  type Track,
} from '@lyrix/shared';
import { bridge } from './bridge';

/** Persists through the Rust backend into %APPDATA%\app.lyrix.desktop\storage\*.json. */
const storage: KeyValueStorage = {
  getItem: (k) => bridge.storage.getItem(k),
  setItem: (k, v) => bridge.storage.setItem(k, v),
  removeItem: (k) => bridge.storage.removeItem(k),
};

/** Music/lyrics requests run in the Rust backend (no CORS, real User-Agent). */
const ipcHttp: HttpClient = {
  async getJson<T>(url: string, options: { headers?: Record<string, string>; signal?: AbortSignal } = {}) {
    const { signal } = options;
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const request = bridge.http.getJson(url, options.headers);
    const result = signal
      ? await Promise.race([
          request,
          new Promise<never>((_, reject) =>
            signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }),
          ),
        ])
      : await request;
    if (result.status === 0) throw new NetworkError('You appear to be offline', url);
    if (result.status === 403) throw new HttpError('Blocked host', 403, url);
    return { status: result.status, data: result.data as T | null };
  },
};

let httpImpl: HttpClient = ipcHttp;
/** Swap the transport (fixture mode for tests and screenshots). */
export function setHttpClient(client: HttpClient) {
  httpImpl = client;
}
const http: HttpClient = { getJson: (url, options) => httpImpl.getJson(url, options) };

export const core = new LyrixCore({
  storage,
  http,
  defaultSettings: { windowMaterial: 'mica', minimizeToTray: false, syncServerUrl: __DEFAULT_SYNC_URL__ },
  builtInYouTubeApiKey: BUILT_IN_YOUTUBE_API_KEY,
});

/** User-facing message for a failed request. */
export function describeError(err: unknown): string {
  if (isAbortError(err)) return 'Cancelled';
  if (err instanceof NetworkError) return "You're offline. Check your connection and try again.";
  if (err instanceof HttpError) return err.status >= 500 ? 'The service is having trouble right now.' : 'Something went wrong loading this.';
  return err instanceof Error ? err.message : 'Something went wrong.';
}

/**
 * Library entries sync to every device, so drop heavy embedded artwork
 * (data: URLs from local files) before storing a track.
 */
export function forLibrary(track: Track): Track {
  if (track.artworkUrl?.startsWith('data:') && track.artworkUrl.length > 48_000) {
    return { ...track, artworkUrl: undefined };
  }
  return track;
}
