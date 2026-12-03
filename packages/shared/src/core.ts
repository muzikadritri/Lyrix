import type { HttpClient } from './http';
import * as lib from './library';
import { cleanArtist, cleanTitle, MusicApi } from './music';
import {
  createStore,
  DEFAULT_SETTINGS,
  hydrateSession,
  hydrateSettings,
  persistStore,
  STORAGE_KEYS,
  type KeyValueStorage,
  type Store,
} from './store';
import { type NowPlaying, nowPlayingKey, pickTrackForNowPlaying, trackFromNowPlaying } from './nowplaying';
import { normalizeServerUrl, SyncClient, SyncEngine, type SyncStatus } from './sync';
import type { LibraryState, Playlist, Session, Settings, Track, User } from './types';
import {
  hydrateYouTubeMatches,
  isMatchFresh,
  parseYouTubeId,
  rememberMatch,
  YouTubeApi,
  YouTubeError,
  type YouTubeMatch,
} from './youtube';

export interface LyrixCoreOptions {
  /** Where library + settings live (JSON files on Windows, AsyncStorage on iOS). */
  storage: KeyValueStorage;
  /** Where the auth token lives (Keychain on iOS). Defaults to `storage`. */
  secureStorage?: KeyValueStorage;
  /** Transport for music / lyrics APIs. */
  http?: HttpClient;
  /** Transport for the sync server. */
  fetchImpl?: typeof fetch;
  /** Platform defaults layered under persisted settings. */
  defaultSettings?: Partial<Settings>;
  /** YouTube key used when the user hasn't saved their own (apps pass `BUILT_IN_YOUTUBE_API_KEY`). */
  builtInYouTubeApiKey?: string;
}

/**
 * Platform-agnostic application core shared by the Windows and iPhone apps:
 * persisted stores, the music/lyrics API, the account system and sync.
 * UI layers subscribe to the stores and call these actions.
 */
export class LyrixCore {
  readonly library: Store<LibraryState> = createStore(lib.emptyLibrary());
  readonly settings: Store<Settings>;
  readonly session: Store<Session | null> = createStore<Session | null>(null);
  readonly music: MusicApi;
  readonly sync: SyncEngine;
  /** Finds full-length songs for YouTube's official embedded player. */
  readonly youtube: YouTubeApi;
  /** Remembered track → YouTube video matches (persisted, per device). */
  readonly youtubeMatches: Store<Record<string, YouTubeMatch>> = createStore<Record<string, YouTubeMatch>>({});
  private nowPlayingCache = new Map<string, Track>();
  private defaults: Settings;
  private disposers: (() => void)[] = [];
  private flushers: (() => Promise<void>)[] = [];
  private ready: Promise<void> | null = null;

  constructor(private options: LyrixCoreOptions) {
    this.defaults = { ...DEFAULT_SETTINGS, ...options.defaultSettings };
    this.settings = createStore(this.defaults);
    this.music = new MusicApi({ http: options.http, country: this.defaults.country });
    this.sync = new SyncEngine({
      library: this.library,
      getSession: () => this.session.getState(),
      onUnauthorized: () => void this.signOut({ keepLocal: true }),
      fetchImpl: options.fetchImpl,
    });
    this.youtube = new YouTubeApi({
      http: options.http,
      getApiKey: () => this.settings.getState().youtubeApiKey.trim() || this.builtInYouTubeKey,
      getCountry: () => this.settings.getState().country,
    });
  }

  /** The shipped key ('' when this build has none). The user's own key always wins. */
  get builtInYouTubeKey(): string {
    return this.options.builtInYouTubeApiKey?.trim() ?? '';
  }

  /** Load persisted state and start background sync. Idempotent. */
  init(): Promise<void> {
    if (!this.ready) this.ready = this.load();
    return this.ready;
  }

  private async load() {
    const { storage } = this.options;
    const secure = this.options.secureStorage ?? storage;
    const results = await Promise.all([
      persistStore(this.library, storage, STORAGE_KEYS.library, lib.hydrateLibrary, 400),
      persistStore(this.settings, storage, STORAGE_KEYS.settings, (raw) => hydrateSettings(raw, this.defaults), 150),
      persistStore(this.session, secure, STORAGE_KEYS.session, hydrateSession, 0),
      persistStore(this.youtubeMatches, storage, STORAGE_KEYS.youtube, hydrateYouTubeMatches, 500),
    ]);
    for (const r of results) {
      this.disposers.push(r.dispose);
      this.flushers.push(r.flush);
    }
    this.music.country = this.settings.getState().country;
    this.disposers.push(
      this.settings.subscribe((s, prev) => {
        if (s.country !== prev.country) this.music.country = s.country;
      }),
    );
    this.sync.start();
  }

  async flush(): Promise<void> {
    await Promise.all(this.flushers.map((f) => f()));
  }

  dispose(): void {
    this.sync.stop();
    for (const d of this.disposers) d();
    this.disposers = [];
  }

  /* ------------------------------- Library ------------------------------- */

  isFavorite(trackId: string): boolean {
    return lib.isFavorite(this.library.getState(), trackId);
  }

  toggleFavorite(track: Track): boolean {
    this.library.setState((s) => lib.toggleFavorite(s, track));
    return this.isFavorite(track.id);
  }

  createPlaylist(name: string, tracks: Track[] = [], description?: string): Playlist {
    let created: Playlist | null = null;
    this.library.setState((s) => {
      const r = lib.createPlaylist(s, { name, tracks, description });
      created = r.playlist;
      return r.state;
    });
    return created!;
  }

  renamePlaylist(id: string, name: string, description?: string): void {
    this.library.setState((s) => lib.updatePlaylist(s, id, { name, description }));
  }

  deletePlaylist(id: string): void {
    this.library.setState((s) => lib.deletePlaylist(s, id));
  }

  addToPlaylist(id: string, track: Track): boolean {
    const before = this.library.getState();
    this.library.setState((s) => lib.addToPlaylist(s, id, track));
    return this.library.getState() !== before;
  }

  removeFromPlaylist(id: string, trackId: string): void {
    this.library.setState((s) => lib.removeFromPlaylist(s, id, trackId));
  }

  movePlaylistTrack(id: string, from: number, to: number): void {
    this.library.setState((s) => lib.moveInPlaylist(s, id, from, to));
  }

  recordView(track: Track): void {
    this.library.setState((s) => lib.pushRecent(s, track));
  }

  clearRecents(): void {
    this.library.setState((s) => lib.clearRecents(s));
  }

  /* ------------------------------- Settings ------------------------------ */

  updateSettings(patch: Partial<Settings>): void {
    this.settings.setState((s) => ({ ...s, ...patch }));
  }

  resetSettings(): void {
    this.settings.setState({ ...this.defaults });
  }

  /* --------------------------- Full songs (YouTube) ---------------------- */

  /** The remembered video for a track (undefined = never searched). */
  youtubeMatchFor(trackId: string): YouTubeMatch | undefined {
    return this.youtubeMatches.getState()[trackId];
  }

  /**
   * Finds the YouTube video to play a track in full. Returns null when
   * none fits. Throws a `YouTubeError` when there's no key, the key is bad
   * or the daily quota is used up, unless a match is already remembered.
   */
  async findYouTubeVideo(track: Track, options: { signal?: AbortSignal; force?: boolean } = {}): Promise<YouTubeMatch | null> {
    const known = this.youtubeMatchFor(track.id);
    if (!options.force && isMatchFresh(known)) return known.videoId ? known : null;
    if (known?.manual) return known;
    const video = await this.youtube.findForTrack(track, options.signal);
    const match: YouTubeMatch = video
      ? { videoId: video.id, title: video.title, channel: video.channel, durationMs: video.durationMs, matchedAt: Date.now() }
      : { videoId: null, matchedAt: Date.now() };
    this.youtubeMatches.setState((m) => rememberMatch(m, track.id, match));
    return video ? match : null;
  }

  /** Uses a pasted YouTube link (or id) for this track. Works without a key. */
  setYouTubeLink(track: Track, input: string): YouTubeMatch {
    const videoId = parseYouTubeId(input);
    if (!videoId) throw new YouTubeError('invalid_link', 'That is not a YouTube link.');
    const match: YouTubeMatch = { videoId, manual: true, matchedAt: Date.now() };
    this.youtubeMatches.setState((m) => rememberMatch(m, track.id, match));
    // Fill in title/duration in the background when a key is available.
    if (this.youtube.hasKey) {
      void this.youtube
        .videos([videoId])
        .then(([v]) => {
          if (!v) return;
          this.youtubeMatches.setState((m) =>
            m[track.id]?.videoId === videoId ? { ...m, [track.id]: { ...m[track.id]!, title: v.title, channel: v.channel, durationMs: v.durationMs } } : m,
          );
        })
        .catch(() => undefined);
    }
    return match;
  }

  /** Forgets the remembered video (the next play searches again). */
  clearYouTubeMatch(trackId: string): void {
    this.youtubeMatches.setState((m) => {
      if (!(trackId in m)) return m;
      const next = { ...m };
      delete next[trackId];
      return next;
    });
  }

  /** Checks a YouTube API key without saving it. */
  async testYouTubeKey(key: string): Promise<{ ok: boolean; message: string }> {
    try {
      await this.youtube.testKey(key);
      return { ok: true, message: 'Key works. Full songs are on.' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Could not check the key' };
    }
  }

  /* ------------------------ Now playing (other apps) --------------------- */

  /**
   * Maps what another app is playing (Spotify, a browser, …) to a catalog
   * track with artwork and duration, falling back to a track built from the
   * media session itself. Results are cached per song.
   */
  async resolveNowPlaying(np: NowPlaying, signal?: AbortSignal): Promise<Track> {
    const key = nowPlayingKey(np);
    const cached = this.nowPlayingCache.get(key);
    if (cached) return cached;
    let track: Track | null = null;
    try {
      const fallback = trackFromNowPlaying(np);
      const results = await this.music.search(`${cleanArtist(fallback.artist)} ${cleanTitle(fallback.title)}`, { signal, limit: 10 });
      track = pickTrackForNowPlaying(np, results);
    } catch {
      if (signal?.aborted) throw new Error('aborted');
    }
    track ??= trackFromNowPlaying(np);
    if (this.nowPlayingCache.size > 200) this.nowPlayingCache.clear();
    this.nowPlayingCache.set(key, track);
    return track;
  }

  /* -------------------------------- Account ------------------------------ */

  private client(serverUrl?: string): SyncClient {
    const url = normalizeServerUrl(serverUrl ?? this.settings.getState().syncServerUrl);
    return new SyncClient(url, this.options.fetchImpl);
  }

  async signUp(input: { email: string; password: string; displayName?: string; serverUrl: string }): Promise<User> {
    const client = this.client(input.serverUrl);
    const res = await client.register({ email: input.email.trim(), password: input.password, displayName: input.displayName?.trim() });
    this.startSession({ serverUrl: client.baseUrl, token: res.token, user: res.user });
    return res.user;
  }

  async signIn(input: { email: string; password: string; serverUrl: string }): Promise<User> {
    const client = this.client(input.serverUrl);
    const res = await client.login({ email: input.email.trim(), password: input.password });
    this.startSession({ serverUrl: client.baseUrl, token: res.token, user: res.user });
    return res.user;
  }

  private startSession(session: Session) {
    this.updateSettings({ syncServerUrl: session.serverUrl });
    // Merge whatever the guest collected into the account.
    this.library.setState((s) => lib.prepareForAccountMerge(s));
    this.session.setState(session);
    this.sync.refreshIdleStatus();
    void this.sync.sync();
  }

  async signOut(options: { keepLocal?: boolean } = {}): Promise<void> {
    this.session.setState(null);
    this.library.setState((s) => (options.keepLocal === false ? lib.emptyLibrary() : lib.detachFromAccount(s)));
    this.sync.refreshIdleStatus();
    await this.flush();
  }

  async updateDisplayName(displayName: string): Promise<void> {
    const session = this.session.getState();
    if (!session) return;
    const res = await this.client(session.serverUrl).updateProfile(session.token, { displayName });
    this.session.setState({ ...session, user: res.user });
  }

  async deleteAccount(): Promise<void> {
    const session = this.session.getState();
    if (!session) return;
    await this.client(session.serverUrl).deleteAccount(session.token);
    await this.signOut({ keepLocal: true });
  }

  async testServer(serverUrl: string): Promise<{ ok: boolean; message: string }> {
    try {
      const res = await this.client(serverUrl).health();
      return { ok: Boolean(res.ok), message: res.ok ? `Connected to ${res.name} ${res.version}` : 'Server is not healthy' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Could not reach the server' };
    }
  }

  syncNow(): Promise<void> {
    return this.sync.sync();
  }

  getSyncStatus(): SyncStatus {
    return this.sync.getStatus();
  }
}
