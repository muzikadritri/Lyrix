/**
 * Where a track's metadata came from: the iTunes catalog, a local audio
 * file, or another app's media session ("now playing" from Spotify etc.).
 */
export type TrackSource = 'itunes' | 'local' | 'external';

export interface Track {
  /** Stable id, namespaced by source: `itunes:1440841365` or `local:<hash>`. */
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  album?: string;
  /** Square artwork, ~600px. */
  artworkUrl?: string;
  /** Full track length in ms (used to match synced lyrics). */
  durationMs?: number;
  /** 30-second Apple Music preview clip. */
  previewUrl?: string;
  releaseYear?: number;
  genre?: string;
  explicit?: boolean;
  /** Apple Music / iTunes store link. */
  storeUrl?: string;
}

export interface LyricLine {
  /** Start time in ms from the beginning of the track. */
  time: number;
  text: string;
  /**
   * Word (or syllable) timing from enhanced LRC `<mm:ss.xx>` tags, in order.
   * Each piece starts at `time` and covers `text` from `at` up to the next piece.
   */
  words?: LyricWord[];
  /** When the last word ends, if the source marks it (enhanced LRC's closing tag). */
  end?: number;
}

export interface LyricWord {
  /** Start time in ms from the beginning of the track. */
  time: number;
  /** Index of the piece's first character in `LyricLine.text`. */
  at: number;
}

export interface Lyrics {
  trackId: string;
  /** Plain, unsynced lyrics text (may be derived from synced lines). */
  plain: string | null;
  /** Time-synced lines, sorted by time. Null when only plain text exists. */
  synced: LyricLine[] | null;
  instrumental: boolean;
  /** Track length reported by the lyrics provider (ms). */
  durationMs?: number;
  source: 'lrclib' | 'embedded' | 'none';
  fetchedAt: number;
}

/** Base fields for anything that synchronises between devices. */
export interface SyncedEntity {
  id: string;
  /** Client clock (ms) of the last edit — used for last-write-wins. */
  updatedAt: number;
  /** Tombstone flag; deleted entities are kept so deletions propagate. */
  deleted?: boolean;
}

export interface Favorite extends SyncedEntity {
  /** Same as `track.id`. */
  id: string;
  track: Track;
  addedAt: number;
}

export interface Playlist extends SyncedEntity {
  name: string;
  description?: string;
  tracks: Track[];
  createdAt: number;
}

export interface RecentItem {
  track: Track;
  viewedAt: number;
}

export interface LibraryState {
  favorites: Record<string, Favorite>;
  playlists: Record<string, Playlist>;
  recents: RecentItem[];
  /** Ids edited locally since the last successful sync. */
  dirty: { favorites: string[]; playlists: string[] };
  /** Server change cursor from the last successful sync. */
  cursor: number;
  lastSyncedAt: number | null;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
}

export interface Session {
  serverUrl: string;
  token: string;
  user: User;
}

export interface Settings {
  theme: 'system' | 'dark' | 'light';
  lyricSize: 'small' | 'medium' | 'large';
  /** Keep the active lyric line centred automatically. */
  autoScroll: boolean;
  /** Show a translucent karaoke progress fill on the active line. */
  karaokeFill: boolean;
  /** Global lyric offset in ms (positive = lyrics later). */
  lyricOffsetMs: number;
  /** Storefront for search and charts (ISO 3166 alpha-2). */
  country: string;
  /** Default sync server used by the sign-in form. */
  syncServerUrl: string;
  /** iOS only. */
  haptics: boolean;
  /** Windows only: Mica / Acrylic window material on Windows 11. */
  windowMaterial: 'mica' | 'acrylic' | 'none';
  /** Windows only. */
  minimizeToTray: boolean;
  /**
   * Free YouTube Data API v3 key used to find full-length songs. Songs play
   * in YouTube's official embedded player. Empty = previews / sing-along only.
   */
  youtubeApiKey: string;
  /** Play the full song through YouTube when a match is found. */
  fullSongs: boolean;
  /** Service used by the "Open in …" button. */
  openIn: 'spotify' | 'youtubeMusic' | 'youtube' | 'appleMusic';
  /** Windows: follow what Spotify / other players are playing and show its lyrics. */
  followNowPlaying: boolean;
}

/* ----------------------------- Sync protocol ----------------------------- */

export type EntityKind = 'favorite' | 'playlist';

export interface SyncChange {
  kind: EntityKind;
  id: string;
  updatedAt: number;
  deleted: boolean;
  /** Full entity payload (omitted for tombstones). */
  data: Favorite | Playlist | null;
}

export interface SyncRequest {
  /** Last server cursor the client has seen (0 = everything). */
  since: number;
  changes: SyncChange[];
}

export interface SyncResponse {
  cursor: number;
  serverTime: number;
  changes: SyncChange[];
  /** More changes are waiting after `cursor` (the client should sync again). */
  hasMore?: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}
