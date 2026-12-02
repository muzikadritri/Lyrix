import { buildUrl, createFetchHttpClient, HttpError, USER_AGENT, type HttpClient } from './http';
import { parseLrc, plainFromSynced } from './lrc';
import type { Lyrics, Track } from './types';

/* --------------------------------- iTunes -------------------------------- */

export interface ItunesTrack {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  artworkUrl60?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackExplicitness?: string;
  trackViewUrl?: string;
}

interface ItunesResponse {
  resultCount: number;
  results: ItunesTrack[];
}

export interface RssSong {
  id: string;
  name: string;
  artistName: string;
  artworkUrl100?: string;
  releaseDate?: string;
  url?: string;
  contentAdvisoryRating?: string;
  genres?: { name: string }[];
}

interface RssResponse {
  feed?: { title?: string; results?: RssSong[] };
}

/** One entry of the legacy iTunes RSS feed (itunes.apple.com/<cc>/rss/topsongs/…/json). */
export interface LegacyRssEntry {
  'im:name'?: { label?: string };
  'im:artist'?: { label?: string };
  'im:image'?: { label?: string }[];
  'im:releaseDate'?: { label?: string };
  id?: { label?: string; attributes?: { 'im:id'?: string } };
  category?: { attributes?: { label?: string; term?: string } };
}

interface LegacyRssResponse {
  feed?: { entry?: LegacyRssEntry | LegacyRssEntry[] };
}

/** Converts a legacy iTunes RSS entry into the RSS v2 song shape. */
export function rssSongFromLegacy(e: LegacyRssEntry): RssSong | null {
  const id = e.id?.attributes?.['im:id'];
  const name = e['im:name']?.label;
  const artistName = e['im:artist']?.label;
  if (!id || !name || !artistName) return null;
  const images = e['im:image'] ?? [];
  return {
    id,
    name,
    artistName,
    artworkUrl100: images[images.length - 1]?.label,
    releaseDate: e['im:releaseDate']?.label,
    url: e.id?.label,
    genres: e.category?.attributes?.label ? [{ name: e.category.attributes.label }] : undefined,
  };
}

/** Swap the size segment of an mzstatic artwork URL (e.g. 100x100bb → 600x600bb). */
export function artworkAt(url: string | undefined, size: number): string | undefined {
  if (!url) return undefined;
  return url.replace(/\/(\d+)x(\d+)(bb|cc|sr)?(-\d+)?\.(jpg|jpeg|png|webp)$/i, `/${size}x${size}bb.jpg`);
}

export function trackFromItunes(item: ItunesTrack): Track | null {
  if (!item.trackId || !item.trackName || !item.artistName) return null;
  const year = item.releaseDate ? new Date(item.releaseDate).getUTCFullYear() : undefined;
  return {
    id: `itunes:${item.trackId}`,
    source: 'itunes',
    title: item.trackName,
    artist: item.artistName,
    album: item.collectionName,
    artworkUrl: artworkAt(item.artworkUrl100 ?? item.artworkUrl60, 600),
    durationMs: item.trackTimeMillis,
    previewUrl: item.previewUrl,
    releaseYear: Number.isFinite(year) ? year : undefined,
    genre: item.primaryGenreName,
    explicit: item.trackExplicitness === 'explicit',
    storeUrl: item.trackViewUrl,
  };
}

export function trackFromRss(item: RssSong): Track {
  const year = item.releaseDate ? new Date(item.releaseDate).getUTCFullYear() : undefined;
  return {
    id: `itunes:${item.id}`,
    source: 'itunes',
    title: item.name,
    artist: item.artistName,
    artworkUrl: artworkAt(item.artworkUrl100, 600),
    releaseYear: Number.isFinite(year) ? year : undefined,
    genre: item.genres?.[0]?.name,
    explicit: item.contentAdvisoryRating === 'Explict' || item.contentAdvisoryRating === 'Explicit',
    storeUrl: item.url,
  };
}

/* --------------------------------- LRCLIB -------------------------------- */

export interface LrclibRecord {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string | null;
  duration?: number | null;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

/**
 * Remove decorations that hurt lyric matching:
 * "Song (feat. X)", "Song - Remastered 2011", "Song [Live]".
 */
export function cleanTitle(title: string): string {
  return title
    .replace(/\s*[([](feat\.?|ft\.?|with|prod\.?)[^)\]]*[)\]]/gi, '')
    .replace(/\s+-\s+(.*remaster.*|.*version|live.*|.*edit|.*mix|mono|stereo|single)$/i, '')
    .replace(/\s*[([](.*remaster.*|live.*|.*version|.*edit|deluxe.*|bonus track)[)\]]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function cleanArtist(artist: string): string {
  return artist.split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bx\b|\band\b)\s*/i)[0]!.trim() || artist;
}

/**
 * Lower-cases, strips accents and punctuation. Unicode-aware, so titles in
 * any script (Cyrillic, CJK, Arabic, …) keep their letters.
 */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const normalize = normalizeText;

/** Score a candidate lyric record against a track (higher is better). */
export function scoreLyricMatch(track: Track, rec: LrclibRecord): number {
  let score = 0;
  const t = normalize(cleanTitle(track.title));
  const rt = normalize(cleanTitle(rec.trackName));
  if (t === rt) score += 50;
  else if (rt.includes(t) || t.includes(rt)) score += 25;
  else return -1;

  const a = normalize(cleanArtist(track.artist));
  const ra = normalize(rec.artistName);
  if (ra === a) score += 30;
  else if (ra.includes(a) || a.includes(ra)) score += 15;
  else score -= 20;

  if (track.durationMs && rec.duration) {
    const diff = Math.abs(track.durationMs / 1000 - rec.duration);
    if (diff <= 2) score += 25;
    else if (diff <= 5) score += 10;
    else if (diff > 15) score -= 30;
  }
  if (rec.syncedLyrics) score += 12;
  if (rec.plainLyrics) score += 3;
  return score;
}

export function lyricsFromLrclib(trackId: string, rec: LrclibRecord | null): Lyrics {
  if (!rec) {
    return { trackId, plain: null, synced: null, instrumental: false, source: 'none', fetchedAt: Date.now() };
  }
  const synced = rec.syncedLyrics ? parseLrc(rec.syncedLyrics).lines : null;
  const plain = rec.plainLyrics?.trim() || (synced ? plainFromSynced(synced) : null);
  return {
    trackId,
    plain: plain || null,
    synced: synced && synced.length > 0 ? synced : null,
    instrumental: Boolean(rec.instrumental),
    durationMs: rec.duration ? Math.round(rec.duration * 1000) : undefined,
    source: 'lrclib',
    fetchedAt: Date.now(),
  };
}

/* ------------------------------- Music API ------------------------------- */

export interface MusicApiOptions {
  http?: HttpClient;
  country?: string;
  itunesBase?: string;
  rssBase?: string;
  lrclibBase?: string;
}

export interface SearchOptions {
  limit?: number;
  signal?: AbortSignal;
}

class LruCache<V> {
  private map = new Map<string, V>();
  constructor(private max: number) {}
  get(key: string): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, value: V): void {
    this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
}

export class MusicApi {
  readonly http: HttpClient;
  country: string;
  private itunesBase: string;
  private rssBase: string;
  private lrclibBase: string;
  private lyricsCache = new LruCache<Lyrics>(200);
  private searchCache = new LruCache<Track[]>(60);

  constructor(options: MusicApiOptions = {}) {
    this.http = options.http ?? createFetchHttpClient();
    this.country = (options.country ?? 'US').toUpperCase();
    this.itunesBase = options.itunesBase ?? 'https://itunes.apple.com';
    this.rssBase = options.rssBase ?? 'https://rss.applemarketingtools.com';
    this.lrclibBase = options.lrclibBase ?? 'https://lrclib.net';
  }

  private async itunes(path: string, params: Record<string, string | number | undefined>, signal?: AbortSignal) {
    const url = buildUrl(`${this.itunesBase}${path}`, { country: this.country, ...params });
    const res = await this.http.getJson<ItunesResponse>(url, { signal });
    if (res.status !== 200 || !res.data) throw new HttpError(`iTunes request failed (${res.status})`, res.status, url);
    return res.data.results ?? [];
  }

  /** Search songs by title, artist or lyrics snippet. */
  async search(term: string, options: SearchOptions = {}): Promise<Track[]> {
    const q = term.trim();
    if (!q) return [];
    const limit = options.limit ?? 30;
    const key = `${this.country}|${limit}|${q.toLowerCase()}`;
    const cached = this.searchCache.get(key);
    if (cached) return cached;
    const results = await this.itunes(
      '/search',
      { term: q, media: 'music', entity: 'song', limit },
      options.signal,
    );
    const tracks = dedupeTracks(results.map(trackFromItunes).filter((t): t is Track => t !== null));
    this.searchCache.set(key, tracks);
    return tracks;
  }

  /** Resolve full metadata (duration, preview) for iTunes ids. */
  async lookup(ids: string[], signal?: AbortSignal): Promise<Track[]> {
    const numeric = ids.map((id) => id.replace(/^itunes:/, '')).filter((id) => /^\d+$/.test(id));
    if (numeric.length === 0) return [];
    const results = await this.itunes('/lookup', { id: numeric.join(','), entity: 'song' }, signal);
    return results.map(trackFromItunes).filter((t): t is Track => t !== null);
  }

  /** Apple Music "Top Songs" chart for the storefront, enriched with durations and previews. */
  async topSongs(options: SearchOptions = {}): Promise<Track[]> {
    const limit = Math.min(options.limit ?? 25, 100);
    let songs: RssSong[] | null = null;
    let lastError: unknown = null;
    // Apple Music "most played" (RSS v2), then the legacy iTunes top-songs feed,
    // which is served from the same host as search.
    try {
      const url = `${this.rssBase}/api/v2/${this.country.toLowerCase()}/music/most-played/${limit}/songs.json`;
      const res = await this.http.getJson<RssResponse>(url, { signal: options.signal });
      if (res.status === 200 && res.data?.feed?.results?.length) songs = res.data.feed.results;
      else lastError = new HttpError(`Charts request failed (${res.status})`, res.status, url);
    } catch (err) {
      if (options.signal?.aborted) throw err;
      lastError = err;
    }
    if (!songs) {
      const url = `${this.itunesBase}/${this.country.toLowerCase()}/rss/topsongs/limit=${limit}/json`;
      try {
        const res = await this.http.getJson<LegacyRssResponse>(url, { signal: options.signal });
        const entries = res.data?.feed?.entry;
        const list = (Array.isArray(entries) ? entries : entries ? [entries] : []).map(rssSongFromLegacy).filter((x): x is RssSong => x !== null);
        if (res.status === 200 && list.length) songs = list;
        else lastError ??= new HttpError(`Charts request failed (${res.status})`, res.status, url);
      } catch (err) {
        if (options.signal?.aborted) throw err;
        lastError ??= err;
      }
    }
    if (!songs) throw lastError instanceof Error ? lastError : new Error('Charts are unavailable');
    const chart = songs.map(trackFromRss);
    try {
      const enriched = await this.lookup(chart.map((t) => t.id), options.signal);
      const byId = new Map(enriched.map((t) => [t.id, t]));
      return chart.map((t) => ({ ...t, ...byId.get(t.id), artworkUrl: byId.get(t.id)?.artworkUrl ?? t.artworkUrl }));
    } catch {
      return chart;
    }
  }

  /**
   * Find lyrics for a track on LRCLIB: exact signature match first, then a
   * fuzzy search scored by title / artist / duration.
   */
  async lyrics(track: Track, options: { signal?: AbortSignal; force?: boolean } = {}): Promise<Lyrics> {
    if (!options.force) {
      const cached = this.lyricsCache.get(track.id);
      if (cached) return cached;
    }
    const headers = { 'Lrclib-Client': USER_AGENT, 'User-Agent': USER_AGENT };
    let best: LrclibRecord | null = null;

    if (track.durationMs) {
      const url = buildUrl(`${this.lrclibBase}/api/get`, {
        track_name: track.title,
        artist_name: track.artist,
        album_name: track.album,
        duration: Math.round(track.durationMs / 1000),
      });
      const res = await this.http.getJson<LrclibRecord>(url, { headers, signal: options.signal });
      if (res.status === 200 && res.data && (res.data.syncedLyrics || res.data.plainLyrics || res.data.instrumental)) {
        best = res.data;
      }
    }

    if (!best || !best.syncedLyrics) {
      const url = buildUrl(`${this.lrclibBase}/api/search`, {
        track_name: cleanTitle(track.title),
        artist_name: cleanArtist(track.artist),
      });
      const res = await this.http.getJson<LrclibRecord[]>(url, { headers, signal: options.signal });
      if (res.status === 200 && Array.isArray(res.data)) {
        const ranked = res.data
          .map((rec) => ({ rec, score: scoreLyricMatch(track, rec) }))
          .filter((r) => r.score >= 50)
          .sort((a, b) => b.score - a.score);
        const top = ranked[0]?.rec;
        if (top && (!best || (top.syncedLyrics && !best.syncedLyrics))) best = top;
      } else if (res.status >= 500) {
        throw new HttpError(`Lyrics service unavailable (${res.status})`, res.status, url);
      }
    }

    const lyrics = lyricsFromLrclib(track.id, best);
    this.lyricsCache.set(track.id, lyrics);
    return lyrics;
  }

  /** Seed the in-memory lyric cache (e.g. from embedded tags or disk cache). */
  primeLyrics(lyrics: Lyrics): void {
    this.lyricsCache.set(lyrics.trackId, lyrics);
  }
}

export function dedupeTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    const key = `${normalize(t.title)}|${normalize(t.artist)}`;
    if (seen.has(t.id) || seen.has(key)) continue;
    seen.add(t.id);
    seen.add(key);
    out.push(t);
  }
  return out;
}
