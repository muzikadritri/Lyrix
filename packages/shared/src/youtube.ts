/**
 * Full-length playback through YouTube's official embedded player.
 *
 * Lyrix never downloads or extracts audio. Songs play in the official
 * YouTube IFrame player (ads included, as YouTube requires), and the player's
 * clock drives the synced lyrics. This module finds the best video for a
 * track with the YouTube Data API v3. The apps ship a built-in API key, so
 * full songs work out of the box; a user's own free key (Google Cloud, no
 * billing) takes its place. Matches are cached, so each song is searched
 * only once.
 */
import { type HttpClient, createFetchHttpClient } from './http';
import { cleanArtist, cleanTitle, normalizeText } from './music';
import type { Track } from './types';

export const YOUTUBE_API = 'https://www.googleapis.com/youtube/v3';

/**
 * The key every install uses when the user hasn't entered their own.
 * It ships inside the apps, so it is public: keep it restricted to the
 * YouTube Data API v3 in Google Cloud, with no billing account. All users
 * share its daily quota (10,000 units, about 100 new song searches).
 */
export const BUILT_IN_YOUTUBE_API_KEY = 'AIzaSyA1aD3oAHbFH_0gKE6V4ugrz5vGeZon6ow';

export interface YouTubeVideo {
  /** 11-character video id. */
  id: string;
  title: string;
  channel: string;
  channelId?: string;
  durationMs?: number;
  thumbnailUrl?: string;
  embeddable: boolean;
  /** ISO 3166 alpha-2 country codes the video is blocked in (if any). */
  blockedIn?: string[];
  /** If set, the only countries where the video is available. */
  allowedIn?: string[];
}

/** Cached result of matching one Lyrix track to a YouTube video. */
export interface YouTubeMatch {
  /** Null when no suitable video was found (retried after a while). */
  videoId: string | null;
  title?: string;
  channel?: string;
  durationMs?: number;
  /** True when the user pasted the link themselves. */
  manual?: boolean;
  matchedAt: number;
}

export type YouTubeErrorCode = 'no_key' | 'invalid_key' | 'api_disabled' | 'quota' | 'invalid_link' | 'network';

export class YouTubeError extends Error {
  constructor(
    readonly code: YouTubeErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'YouTubeError';
  }
}

const ERROR_MESSAGES: Record<YouTubeErrorCode, string> = {
  no_key: 'Add a free YouTube API key in Settings to play full songs.',
  invalid_key: 'That YouTube API key is not valid.',
  api_disabled: 'Enable "YouTube Data API v3" for your API key in the Google Cloud console.',
  quota: "Today's free YouTube search quota is used up. Songs you already played still work; new searches resume tomorrow.",
  invalid_link: 'That is not a YouTube link.',
  network: "Couldn't reach YouTube. Check your connection.",
};

export function youTubeErrorMessage(code: YouTubeErrorCode): string {
  return ERROR_MESSAGES[code];
}

/** IFrame Player API error codes (onError) → what to tell the user. */
export function youtubePlayerErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'YouTube could not load this video (bad video id).';
    case 5:
      return "This video can't play in the YouTube player here.";
    case 100:
      return 'This YouTube video was removed or made private.';
    case 101:
    case 150:
      return "The video's owner doesn't allow it to play outside YouTube.";
    case 152:
    case 153:
      return 'The YouTube player refused to load here (player configuration error).';
    case -1:
      return "Couldn't load the YouTube player. Check your connection.";
    default:
      return `YouTube couldn't play this video (error ${code}).`;
  }
}

/* ------------------------------ Link parsing ------------------------------ */

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_HOSTS = /(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i;

/**
 * Extracts a video id from anything a user might paste: a bare id,
 * youtube.com/watch?v=…, music.youtube.com/watch?v=…, youtu.be/…,
 * /embed/…, /shorts/…, /live/… and /v/… links.
 */
export function parseYouTubeId(input: string): string | null {
  const raw = input.trim();
  if (ID_RE.test(raw)) return raw;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!YT_HOSTS.test(url.hostname)) return null;
  const v = url.searchParams.get('v');
  if (v && ID_RE.test(v)) return v;
  const parts = url.pathname.split('/').filter(Boolean);
  if (/youtu\.be$/i.test(url.hostname)) return parts[0] && ID_RE.test(parts[0]) ? parts[0] : null;
  const i = parts.findIndex((p) => ['embed', 'shorts', 'live', 'v', 'e'].includes(p));
  const id = i >= 0 ? parts[i + 1] : undefined;
  return id && ID_RE.test(id) ? id : null;
}

/** "PT3M34S" → 214000. */
export function parseIsoDuration(iso: string | undefined): number | undefined {
  if (!iso) return undefined;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso);
  if (!m) return undefined;
  const [, d, h, min, s] = m;
  const ms = (((Number(d ?? 0) * 24 + Number(h ?? 0)) * 60 + Number(min ?? 0)) * 60 + Number(s ?? 0)) * 1000;
  return ms > 0 ? Math.round(ms) : undefined;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code: string) => {
    const lower = code.toLowerCase();
    if (ENTITIES[lower]) return ENTITIES[lower]!;
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(Number(lower.slice(1)));
    return all;
  });
}

/**
 * Strips video decorations from a title: "(Official Video)", "[Lyrics]",
 * "| Visualizer", "(4K Remaster)", "HD", … Keeps meaningful parts such as
 * "(feat. X)" for `cleanTitle` to handle.
 */
export function cleanVideoTitle(title: string): string {
  return decodeEntities(title)
    .replace(/\s*[([](?:official\s*)?(?:music\s*|lyrics?\s*|audio\s*|hd\s*|4k\s*|hq\s*|visuali[sz]er\s*)*(?:video|audio|lyrics?|visuali[sz]er|clip|mv|m\/v)\s*[)\]]/gi, '')
    .replace(/\s*[([](?:official|hd|hq|4k|explicit|clean|color coded lyrics)[)\]]/gi, '')
    .replace(/\s*[|｜]\s*(?:official|lyrics?|audio|video|visuali[sz]er).*$/i, '')
    .replace(/\s+-\s+(?:official\s+)?(?:music\s+)?(?:video|audio|lyrics?)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** "Artist - Topic" / "ArtistVEVO" / "Artist Official" → "Artist". */
export function cleanChannelName(channel: string): string {
  return decodeEntities(channel)
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\s*vevo$/i, '')
    .replace(/\s*(?:official|music|official channel)$/i, '')
    .trim();
}

/* -------------------------------- Matching -------------------------------- */

/** Words that mark a different recording than the album version. */
const ALT_VERSION_WORDS = [
  'live', 'cover', 'karaoke', 'instrumental', 'remix', 'sped up', 'speed up', 'slowed', 'reverb', 'nightcore',
  '8d', 'reaction', 'acoustic', 'piano version', 'tutorial', 'lesson', 'mashup', 'extended', '1 hour', '10 hours',
  'bass boosted', 'parody', 'fan made', 'teaser', 'trailer', 'shorts', 'loop', 'concert', 'session', 'demo',
];

function hasWord(haystack: string, word: string): boolean {
  return new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(haystack);
}

function tokenOverlap(a: string, b: string): number {
  const ta = new Set(a.split(' ').filter(Boolean));
  const tb = new Set(b.split(' ').filter(Boolean));
  if (!ta.size) return 0;
  let n = 0;
  for (const t of ta) if (tb.has(t)) n++;
  return n / ta.size;
}

/**
 * Scores how well a video matches a track. Negative means "reject". The
 * album version ("Artist - Topic" art tracks, official audio) is preferred
 * because synced lyrics are timed to it; music videos often have intros.
 */
export function scoreVideoMatch(track: Track, video: YouTubeVideo, country?: string): number {
  if (!video.embeddable) return -1;
  if (country) {
    const cc = country.toUpperCase();
    if (video.blockedIn?.includes(cc)) return -1;
    if (video.allowedIn && !video.allowedIn.includes(cc)) return -1;
  }
  const title = normalizeText(cleanTitle(track.title));
  const artist = normalizeText(cleanArtist(track.artist));
  const vRaw = normalizeText(decodeEntities(video.title));
  const vTitle = normalizeText(cleanTitle(cleanVideoTitle(video.title)));
  const channel = normalizeText(decodeEntities(video.channel));
  const channelArtist = normalizeText(cleanChannelName(video.channel));
  if (!title) return -1;

  let score = 0;
  if (vTitle === title || vTitle === `${artist} ${title}`) score += 45;
  else if (vTitle.includes(title)) score += 32;
  else if (tokenOverlap(title, vTitle) >= 0.67) score += 12;
  else return -1;

  if (channel === `${artist} topic`) score += 38; // YouTube Music art track: the exact album audio
  else if (channelArtist === artist || channelArtist.replace(/\s/g, '') === artist.replace(/\s/g, '')) score += 24; // official artist channel / VEVO
  else if (vRaw.includes(artist) || channelArtist.includes(artist) || (channelArtist && artist.includes(channelArtist))) score += 14;
  else score -= 18;

  if (track.durationMs && video.durationMs) {
    const diff = Math.abs(track.durationMs - video.durationMs) / 1000;
    if (diff <= 2) score += 30;
    else if (diff <= 5) score += 18;
    else if (diff <= 12) score += 4;
    else if (diff > 30) score -= 20; // e.g. a music video with an intro: playable, sync needs an offset
    else score -= 10;
  }

  const trackWords = normalizeText(track.title);
  for (const w of ALT_VERSION_WORDS) {
    if (hasWord(vRaw, w) && !hasWord(trackWords, w)) score -= 30;
  }
  if (/official audio/.test(vRaw)) score += 8;
  else if (/\baudio\b/.test(vRaw)) score += 4;
  else if (/lyric/.test(vRaw)) score += 2;
  return score;
}

/** Minimum score for an automatic match. */
export const MIN_VIDEO_SCORE = 40;

export function pickBestVideo(track: Track, videos: YouTubeVideo[], country?: string): YouTubeVideo | null {
  let best: YouTubeVideo | null = null;
  let bestScore = MIN_VIDEO_SCORE - 1;
  for (const v of videos) {
    const s = scoreVideoMatch(track, v, country);
    if (s > bestScore) {
      best = v;
      bestScore = s;
    }
  }
  return best;
}

export function youtubeQuery(track: Pick<Track, 'title' | 'artist'>): string {
  return `${cleanArtist(track.artist)} ${cleanTitle(track.title)}`.trim();
}

/* ------------------------------- Embed URLs ------------------------------- */

export interface EmbedOptions {
  /** The embedding page's origin (required by the IFrame API with enablejsapi). */
  origin?: string;
  autoplay?: boolean;
  startMs?: number;
  /** Use youtube-nocookie.com (privacy-enhanced mode). Default true. */
  privacy?: boolean;
}

export function youtubeEmbedUrl(videoId: string, options: EmbedOptions = {}): string {
  const host = options.privacy === false ? 'https://www.youtube.com' : 'https://www.youtube-nocookie.com';
  const p = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', iv_load_policy: '3', fs: '0' });
  if (options.origin) p.set('origin', options.origin);
  if (options.autoplay) p.set('autoplay', '1');
  if (options.startMs) p.set('start', String(Math.floor(options.startMs / 1000)));
  return `${host}/embed/${videoId}?${p}`;
}

export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function youtubeThumbnail(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/* --------------------------------- Client --------------------------------- */

interface ApiError {
  error?: { code?: number; message?: string; errors?: { reason?: string }[]; status?: string; details?: { reason?: string }[] };
}

interface SearchListResponse extends ApiError {
  items?: { id?: { videoId?: string } }[];
}

interface VideoResource {
  id: string;
  snippet?: { title?: string; channelTitle?: string; channelId?: string; thumbnails?: Record<string, { url: string }> };
  contentDetails?: { duration?: string; regionRestriction?: { allowed?: string[]; blocked?: string[] } };
  status?: { embeddable?: boolean; privacyStatus?: string; uploadStatus?: string };
}

interface VideoListResponse extends ApiError {
  items?: VideoResource[];
}

export function videoFromResource(r: VideoResource): YouTubeVideo {
  const thumbs = r.snippet?.thumbnails ?? {};
  return {
    id: r.id,
    title: decodeEntities(r.snippet?.title ?? ''),
    channel: decodeEntities(r.snippet?.channelTitle ?? ''),
    channelId: r.snippet?.channelId,
    durationMs: parseIsoDuration(r.contentDetails?.duration),
    thumbnailUrl: (thumbs.high ?? thumbs.medium ?? thumbs.default)?.url,
    embeddable: r.status?.embeddable !== false && (r.status?.privacyStatus ?? 'public') !== 'private',
    blockedIn: r.contentDetails?.regionRestriction?.blocked,
    allowedIn: r.contentDetails?.regionRestriction?.allowed,
  };
}

/** Maps a YouTube Data API error response to a typed error. */
export function youTubeErrorFrom(status: number, body: unknown): YouTubeError {
  const err = (body as ApiError | null)?.error;
  const reasons = [...(err?.errors ?? []).map((e) => e.reason), ...(err?.details ?? []).map((d) => d.reason), err?.status]
    .filter(Boolean)
    .map((r) => String(r).toLowerCase());
  const message = (err?.message ?? '').toLowerCase();
  let code: YouTubeErrorCode = 'network';
  if (reasons.some((r) => r.includes('quota') || r.includes('ratelimit') || r === 'dailylimitexceeded')) code = 'quota';
  else if (reasons.some((r) => r.includes('accessnotconfigured') || r.includes('service_disabled')) || message.includes('has not been used') || message.includes('is disabled')) code = 'api_disabled';
  else if (reasons.some((r) => r.includes('keyinvalid') || r === 'api_key_invalid') || message.includes('api key not valid') || (status === 400 && message.includes('key'))) code = 'invalid_key';
  else if (status === 403) code = 'invalid_key';
  return new YouTubeError(code, ERROR_MESSAGES[code]);
}

export interface YouTubeApiOptions {
  http?: HttpClient;
  /** Returns the current API key ('' when none). */
  getApiKey: () => string;
  /** Storefront country used to skip region-blocked videos. */
  getCountry?: () => string;
}

export class YouTubeApi {
  private http: HttpClient;
  private inflight = new Map<string, Promise<YouTubeVideo | null>>();

  constructor(private options: YouTubeApiOptions) {
    this.http = options.http ?? createFetchHttpClient();
  }

  get hasKey(): boolean {
    return this.options.getApiKey().trim().length > 0;
  }

  private async call<T extends ApiError>(path: string, params: Record<string, string>, signal?: AbortSignal, keyOverride?: string): Promise<T> {
    const key = (keyOverride ?? this.options.getApiKey()).trim();
    if (!key) throw new YouTubeError('no_key', ERROR_MESSAGES.no_key);
    const qs = new URLSearchParams({ ...params, key });
    let res;
    try {
      res = await this.http.getJson<T>(`${YOUTUBE_API}/${path}?${qs}`, { signal, timeoutMs: 10_000 });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new YouTubeError('network', ERROR_MESSAGES.network);
    }
    if (res.status !== 200 || !res.data || res.data.error) throw youTubeErrorFrom(res.status, res.data);
    return res.data;
  }

  /** Validates a key with the cheapest call (1 quota unit). */
  async testKey(key: string, signal?: AbortSignal): Promise<void> {
    await this.call('i18nLanguages', { part: 'snippet', hl: 'en' }, signal, key);
  }

  /** Details for up to 50 ids (1 quota unit). */
  async videos(ids: string[], signal?: AbortSignal): Promise<YouTubeVideo[]> {
    if (!ids.length) return [];
    const data = await this.call<VideoListResponse>('videos', { part: 'snippet,contentDetails,status', id: ids.slice(0, 50).join(',') }, signal);
    return (data.items ?? []).map(videoFromResource);
  }

  /** Music-category search with durations filled in (101 quota units). */
  async search(query: string, options: { signal?: AbortSignal; maxResults?: number } = {}): Promise<YouTubeVideo[]> {
    const params: Record<string, string> = {
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      videoEmbeddable: 'true',
      maxResults: String(options.maxResults ?? 8),
      q: query,
    };
    const country = this.options.getCountry?.();
    if (country && /^[A-Za-z]{2}$/.test(country)) params.regionCode = country.toUpperCase();
    const data = await this.call<SearchListResponse>('search', params, options.signal);
    const ids = (data.items ?? []).map((i) => i.id?.videoId).filter((id): id is string => Boolean(id && ID_RE.test(id)));
    if (!ids.length) return [];
    const videos = await this.videos(ids, options.signal);
    // Keep the search ranking order.
    return ids.map((id) => videos.find((v) => v.id === id)).filter((v): v is YouTubeVideo => Boolean(v));
  }

  /** Finds the best video for a track, or null. Concurrent calls are shared. */
  findForTrack(track: Track, signal?: AbortSignal): Promise<YouTubeVideo | null> {
    const key = track.id;
    let p = this.inflight.get(key);
    if (!p) {
      p = this.search(youtubeQuery(track), { signal })
        .then((videos) => pickBestVideo(track, videos, this.options.getCountry?.()))
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    return p;
  }
}

/** How long a "nothing found" result is trusted before searching again. */
export const NEGATIVE_MATCH_TTL_MS = 7 * 24 * 3600_000;
/** Cap on remembered matches. */
export const MAX_YOUTUBE_MATCHES = 3000;

export function hydrateYouTubeMatches(raw: unknown): Record<string, YouTubeMatch> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, YouTubeMatch> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const m = v as Partial<YouTubeMatch> | null;
    if (!m || typeof m.matchedAt !== 'number') continue;
    if (m.videoId !== null && !(typeof m.videoId === 'string' && ID_RE.test(m.videoId))) continue;
    out[k] = m as YouTubeMatch;
  }
  return out;
}

/** Adds a match and evicts the oldest automatic ones beyond the cap. */
export function rememberMatch(
  matches: Record<string, YouTubeMatch>,
  trackId: string,
  match: YouTubeMatch,
  max = MAX_YOUTUBE_MATCHES,
): Record<string, YouTubeMatch> {
  const next = { ...matches, [trackId]: match };
  const keys = Object.keys(next);
  if (keys.length <= max) return next;
  const evictable = keys.filter((k) => !next[k]!.manual).sort((a, b) => next[a]!.matchedAt - next[b]!.matchedAt);
  for (const k of evictable.slice(0, keys.length - max)) delete next[k];
  return next;
}

export function isMatchFresh(match: YouTubeMatch | undefined, now = Date.now()): match is YouTubeMatch {
  if (!match) return false;
  return match.videoId !== null || now - match.matchedAt < NEGATIVE_MATCH_TTL_MS;
}
