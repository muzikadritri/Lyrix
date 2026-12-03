/**
 * "Now playing" from other apps: Spotify, YouTube Music in a browser, or any
 * player that reports to the operating system's media controls. On Windows
 * these come from the System Media Transport Controls. Lyrix only reads
 * the title, artist and position, which works with free Spotify accounts
 * and needs no Spotify API access, then shows the synced lyrics.
 */
import { cleanArtist, cleanTitle, normalizeText } from './music';
import type { Track } from './types';
import { cleanChannelName, cleanVideoTitle } from './youtube';

export interface NowPlaying {
  /** Display name of the playing app, e.g. "Spotify", "Google Chrome". */
  app: string;
  /** Platform app id (Windows: SourceAppUserModelId). */
  appId: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  /** Position at `sampledAt`. */
  positionMs: number;
  /** Epoch ms when `positionMs` was measured. */
  sampledAt: number;
  playing: boolean;
  /** Album art as a data: URL, when the app provides it. */
  artworkUrl?: string;
}

/** Apps that play music (and the YouTube Music web app). */
const MUSIC_APPS = /spotify|zunemusic|applemusic|itunes|tidal|deezer|amazon ?music|qobuz|soundcloud|foobar|musicbee|aimp|winamp|youtube music|cinhimbnkkaeohfgghhklpknlkffjgod/i;
/** Longer than this it's a video, a podcast or a mix, not a song. */
export const LONGEST_SONG_MS = 15 * 60_000;

/**
 * Whether what another app plays is a song worth following:
 * `true` (a music app, or the app names an album), `false` (too long for a
 * song: a video, a podcast), or `undefined` when only a catalog match can
 * tell (a browser tab: a music video, or any other video).
 */
export function musicHint(np: Pick<NowPlaying, 'app' | 'appId' | 'album' | 'durationMs'>): boolean | undefined {
  if (np.durationMs && np.durationMs > LONGEST_SONG_MS) return false;
  if (MUSIC_APPS.test(np.appId) || MUSIC_APPS.test(np.app)) return true;
  if (np.album?.trim()) return true;
  return undefined;
}

/** Current position, extrapolated from the last sample while playing. */
export function nowPlayingPosition(np: NowPlaying, now = Date.now()): number {
  const pos = np.playing ? np.positionMs + Math.max(0, now - np.sampledAt) : np.positionMs;
  return np.durationMs ? Math.min(Math.max(0, pos), np.durationMs) : Math.max(0, pos);
}

const CHANNEL_HINT = /(vevo|official|records|music|topic|tv|channel)$/i;

/**
 * Cleans up what browsers report for YouTube / YouTube Music:
 * - artist "Artist - Topic" or "ArtistVEVO" → "Artist"
 * - title "Artist - Song (Official Video)" with a channel as artist → split
 */
export function normalizeNowPlaying(np: Pick<NowPlaying, 'title' | 'artist' | 'album'>): { title: string; artist: string; album?: string } {
  let title = cleanVideoTitle(np.title);
  let artist = cleanChannelName(np.artist ?? '');
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (dash) {
    const [, left, right] = dash as unknown as [string, string, string];
    const l = normalizeText(left);
    const a = normalizeText(artist);
    if (!artist || l === a || a.includes(l) || l.includes(a) || CHANNEL_HINT.test(np.artist ?? '')) {
      artist = left.trim();
      title = right.trim();
    }
  }
  return { title: title.trim(), artist: artist.trim(), album: np.album?.trim() || undefined };
}

export function nowPlayingKey(np: Pick<NowPlaying, 'title' | 'artist'>): string {
  const n = normalizeNowPlaying(np);
  return `${normalizeText(cleanArtist(n.artist))}|${normalizeText(cleanTitle(n.title))}`;
}

/** Scores a catalog track against what's playing; negative = no match. */
export function scoreNowPlayingMatch(np: NowPlaying, track: Track): number {
  const n = normalizeNowPlaying(np);
  const t = normalizeText(cleanTitle(n.title));
  const tt = normalizeText(cleanTitle(track.title));
  if (!t || !tt) return -1;
  let score = 0;
  if (t === tt) score += 50;
  else if (t.includes(tt) || tt.includes(t)) score += 25;
  else return -1;
  const a = normalizeText(cleanArtist(n.artist));
  const ta = normalizeText(track.artist);
  if (a && (ta === a || ta.startsWith(a))) score += 30;
  else if (a && (ta.includes(a) || a.includes(normalizeText(cleanArtist(track.artist))))) score += 15;
  else score -= 25;
  if (np.durationMs && track.durationMs) {
    const diff = Math.abs(np.durationMs - track.durationMs) / 1000;
    if (diff <= 2) score += 20;
    else if (diff <= 6) score += 8;
    else if (diff > 20) score -= 20;
  }
  if (n.album && track.album && normalizeText(n.album) === normalizeText(track.album)) score += 10;
  return score;
}

export function pickTrackForNowPlaying(np: NowPlaying, candidates: Track[]): Track | null {
  let best: Track | null = null;
  let bestScore = 45;
  for (const c of candidates) {
    const s = scoreNowPlayingMatch(np, c);
    if (s > bestScore) {
      best = c;
      bestScore = s;
    }
  }
  return best;
}

/** A track built only from the media session (no catalog match). */
export function trackFromNowPlaying(np: NowPlaying): Track {
  const n = normalizeNowPlaying(np);
  return {
    id: `ext:${nowPlayingKey(np).replace(/\s+/g, '-')}`,
    source: 'external',
    title: n.title || np.title,
    artist: n.artist || np.artist || 'Unknown artist',
    album: n.album,
    durationMs: np.durationMs,
    artworkUrl: np.artworkUrl,
  };
}

/** True when two samples describe the same song (ignoring position). */
export function sameNowPlaying(a: NowPlaying | null | undefined, b: NowPlaying | null | undefined): boolean {
  if (!a || !b) return a === b;
  return a.appId === b.appId && nowPlayingKey(a) === nowPlayingKey(b);
}
