/**
 * Offline fixtures for tests, screenshots and demo mode. All songs, artists
 * and lyrics here are fictional and original to this project. Response
 * shapes mirror the real iTunes Search, Apple Marketing RSS and LRCLIB APIs.
 */
import type { HttpClient, HttpJsonResponse } from './http';
import type { ItunesTrack, LrclibRecord, RssSong } from './music';

function art(seedA: string, seedB: string, label: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${seedA}"/><stop offset="1" stop-color="${seedB}"/></linearGradient><radialGradient id="r" cx="0.75" cy="0.2" r="0.7"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="600" height="600" fill="url(#g)"/><rect width="600" height="600" fill="url(#r)"/><circle cx="300" cy="300" r="150" fill="none" stroke="#fff" stroke-opacity="0.22" stroke-width="2"/><circle cx="300" cy="300" r="96" fill="none" stroke="#fff" stroke-opacity="0.16" stroke-width="2"/><text x="44" y="548" font-family="Segoe UI, Helvetica, Arial" font-weight="800" font-size="54" fill="#fff" fill-opacity="0.92">${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

interface FixtureSong {
  id: number;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  genre: string;
  year: number;
  colors: [string, string];
  lrc?: string;
  plain?: string;
  instrumental?: boolean;
}

const NEON_HARBOR_LRC = `[ti:Neon Harbor]
[ar:The Midnight Static]
[00:00.00]
[00:12.40]Streetlights hum a borrowed tune
[00:16.10]Painting puddles silver-blue
[00:19.80]Every ferry calls your name
[00:23.50]Across the water, soft as rain
[00:27.30]
[00:29.00]And I'm standing at the neon harbor
[00:32.80]Counting boats like I count the hours
[00:36.60]If the tide brings you home tonight
[00:40.20]I'll keep the harbor lights on bright
[00:44.00]♪
[00:52.10]Postcards stacked in a coffee tin
[00:55.90]Every word where the ink wore thin
[00:59.60]You wrote "the sea is wide but kind"
[01:03.30]I read it twice, then read the lines between the lines
[01:08.00]
[01:09.40]And I'm standing at the neon harbor
[01:13.20]Counting boats like I count the hours
[01:17.00]If the tide brings you home tonight
[01:20.60]I'll keep the harbor lights on bright
[01:24.50]♪
[01:36.00]Oh, the gulls know how to wait
[01:39.80]They circle slow above the gate
[01:43.50]So I'll learn patience from the sky
[01:47.20]And let the evening drift on by
[01:51.00]
[01:52.20]And I'm standing at the neon harbor
[01:56.00]Counting boats like I count the hours
[01:59.80]If the tide brings you home tonight
[02:03.40]I'll keep the harbor lights on bright
[02:07.60]Keep the harbor lights on bright
[02:13.00]`;

const PAPER_PLANETS_LRC = `[00:08.20]We drew the planets on the kitchen wall
[00:12.00]Saturn crooked, Jupiter too small
[00:15.70]You said the stars were just the lights
[00:19.30]Of houses where nobody sleeps at night
[00:23.10]
[00:24.60]Paper planets, cardboard moon
[00:28.30]Spinning round the afternoon
[00:32.00]We were astronauts of nothing at all
[00:35.80]Paper planets on the kitchen wall
[00:40.00]♪
[00:48.40]Now the wall is painted white
[00:52.20]But I still trace the orbits late at night
[00:55.90]Some things fade but some things stay
[00:59.60]Like a comet coming back one day
[01:03.40]
[01:04.80]Paper planets, cardboard moon
[01:08.50]Spinning round the afternoon
[01:12.20]We were astronauts of nothing at all
[01:16.00]Paper planets on the kitchen wall
[01:21.00]`;

const SLOW_SIGNAL_LRC = `[00:05.00]Static on the radio
[00:08.40]Somewhere a station I used to know
[00:11.90]Turn the dial, turn it slow
[00:15.30]Find the frequency where the heartbeats go
[00:19.00]
[00:20.10]Slow signal, are you there?
[00:23.60]Breaking up but I don't care
[00:27.10]Every crackle sounds like you
[00:30.70]Slow signal, coming through
[00:34.50]`;

const SONGS: FixtureSong[] = [
  { id: 900000001, title: 'Neon Harbor', artist: 'The Midnight Static', album: 'Lights Over Water', durationMs: 214_000, genre: 'Alternative', year: 2025, colors: ['#FF7A45', '#4B1D6B'], lrc: NEON_HARBOR_LRC },
  { id: 900000002, title: 'Paper Planets', artist: 'Juniper Vale', album: 'Kitchen Wall Astronomy', durationMs: 186_000, genre: 'Indie Pop', year: 2024, colors: ['#38BDF8', '#1E1B4B'], lrc: PAPER_PLANETS_LRC },
  { id: 900000003, title: 'Slow Signal', artist: 'Radio Ghosts', album: 'Frequencies', durationMs: 198_000, genre: 'Electronic', year: 2026, colors: ['#34D399', '#0F3D3E'], lrc: SLOW_SIGNAL_LRC },
  { id: 900000004, title: 'Golden Hour Freeway (feat. Nova Reyes)', artist: 'Sunset Arcade', album: 'Drive Time', durationMs: 201_000, genre: 'Pop', year: 2026, colors: ['#FBBF24', '#B4235A'], plain: "Windows down and the radio loud\nWe're the only car beneath the cloud\nGolden hour on the freeway\nChasing the sun the whole way" },
  { id: 900000005, title: 'Velvet Static', artist: 'Mira Kael', album: 'Velvet Static', durationMs: 232_000, genre: 'R&B/Soul', year: 2025, colors: ['#F472B6', '#3B0A2A'], plain: 'Velvet static in the air\nYour voice is everywhere' },
  { id: 900000006, title: 'Cartographer', artist: 'Low Tide Choir', album: 'Maps for Nowhere', durationMs: 247_000, genre: 'Folk', year: 2023, colors: ['#A3E635', '#1A2E05'] },
  { id: 900000007, title: 'Afterglow Theory', artist: 'Polychrome', album: 'Spectra', durationMs: 205_000, genre: 'Dance', year: 2026, colors: ['#818CF8', '#111827'], instrumental: true },
  { id: 900000008, title: 'Glass Houses', artist: 'Ada Lune', album: 'Reflections', durationMs: 191_000, genre: 'Singer/Songwriter', year: 2026, colors: ['#E2E8F0', '#334155'], plain: 'We live in glass houses\nSo we learned to throw light' },
];

export const FIXTURE_SONGS = SONGS;

function toItunes(s: FixtureSong): ItunesTrack {
  return {
    wrapperType: 'track',
    kind: 'song',
    trackId: s.id,
    trackName: s.title,
    artistName: s.artist,
    collectionName: s.album,
    artworkUrl100: art(s.colors[0], s.colors[1], s.album.split(' ')[0]!),
    trackTimeMillis: s.durationMs,
    previewUrl: undefined,
    releaseDate: `${s.year}-03-14T12:00:00Z`,
    primaryGenreName: s.genre,
    trackExplicitness: 'notExplicit',
    trackViewUrl: undefined,
  };
}

function toRss(s: FixtureSong): RssSong {
  return {
    id: String(s.id),
    name: s.title,
    artistName: s.artist,
    artworkUrl100: art(s.colors[0], s.colors[1], s.album.split(' ')[0]!),
    releaseDate: `${s.year}-03-14`,
    genres: [{ name: s.genre }],
  };
}

function toLrclib(s: FixtureSong): LrclibRecord {
  return {
    id: s.id - 900000000,
    trackName: s.title.replace(/\s*\(feat\.[^)]*\)/, ''),
    artistName: s.artist,
    albumName: s.album,
    duration: s.durationMs / 1000,
    instrumental: Boolean(s.instrumental),
    plainLyrics: s.plain ?? (s.lrc ? s.lrc.replace(/\[[^\]]*\]/g, '').replace(/♪/g, '').trim() : null),
    syncedLyrics: s.lrc ?? null,
  };
}

function matches(s: FixtureSong, q: string): boolean {
  const n = q.toLowerCase();
  return [s.title, s.artist, s.album, s.lrc ?? '', s.plain ?? ''].some((f) => f.toLowerCase().includes(n));
}

/** Resolve a request URL to a canned response, or null if not a fixture URL. */
/** Any key works in fixtures mode except these two, which simulate errors. */
export const FIXTURE_YOUTUBE_KEYS = { valid: 'fixture-youtube-key', invalid: 'invalid-key', quota: 'quota-key' } as const;

interface FixtureVideo {
  id: string;
  title: string;
  channelTitle: string;
  durationMs: number;
  embeddable: boolean;
  songId: number;
}

/**
 * Fictional YouTube results per song: the "Artist - Topic" art track (the
 * right match), a longer music video and a live version (decoys).
 */
export const FIXTURE_VIDEOS: FixtureVideo[] = SONGS.flatMap((s, i) => {
  const n = String(i + 1).padStart(2, '0');
  return [
    { id: `LyrixTopic${n.slice(-1)}`, title: s.title, channelTitle: `${s.artist} - Topic`, durationMs: s.durationMs + 400, embeddable: true, songId: s.id },
    { id: `LyrixVideo${n.slice(-1)}`, title: `${s.artist} - ${s.title} (Official Video)`, channelTitle: `${s.artist.replace(/\s+/g, '')}VEVO`, durationMs: s.durationMs + 38_000, embeddable: true, songId: s.id },
    { id: `LyrixLive0${n.slice(-1)}`, title: `${s.title} (Live at the Roundhouse)`, channelTitle: s.artist, durationMs: s.durationMs + 21_000, embeddable: true, songId: s.id },
  ];
});

function isoDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  return `PT${Math.floor(total / 60)}M${total % 60}S`;
}

function youtubeError(status: number, reason: string, message: string) {
  return { status, body: { error: { code: status, message, errors: [{ reason, message }] } } };
}

function youtubeFixture(u: URL): { status: number; body: unknown } | null {
  const p = u.searchParams;
  const key = p.get('key') ?? '';
  if (!key) return youtubeError(403, 'forbidden', 'The request is missing a valid API key.');
  if (key === FIXTURE_YOUTUBE_KEYS.invalid) return youtubeError(400, 'keyInvalid', 'API key not valid. Please pass a valid API key.');
  if (key === FIXTURE_YOUTUBE_KEYS.quota) return youtubeError(403, 'quotaExceeded', 'The request cannot be completed because you have exceeded your quota.');
  const path = u.pathname.replace('/youtube/v3/', '');
  if (path === 'i18nLanguages') return { status: 200, body: { items: [{ id: 'en', snippet: { hl: 'en', name: 'English' } }] } };
  if (path === 'search') {
    const words = (p.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const songs = SONGS.filter((s) => words.every((w) => matches(s, w)));
    const items = FIXTURE_VIDEOS.filter((v) => songs.some((s) => s.id === v.songId))
      .slice(0, Number(p.get('maxResults') ?? 5))
      // search.list returns HTML-escaped titles
      .map((v) => ({ id: { kind: 'youtube#video', videoId: v.id }, snippet: { title: v.title.replace(/'/g, '&#39;'), channelTitle: v.channelTitle } }));
    return { status: 200, body: { items } };
  }
  if (path === 'videos') {
    const ids = (p.get('id') ?? '').split(',');
    const items = FIXTURE_VIDEOS.filter((v) => ids.includes(v.id)).map((v) => ({
      id: v.id,
      snippet: { title: v.title, channelTitle: v.channelTitle, thumbnails: {} },
      contentDetails: { duration: isoDuration(v.durationMs) },
      status: { embeddable: v.embeddable, privacyStatus: 'public' },
    }));
    return { status: 200, body: { items } };
  }
  return null;
}

export function fixtureResponse(url: string): { status: number; body: unknown } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const p = u.searchParams;
  if (u.hostname === 'www.googleapis.com' && u.pathname.startsWith('/youtube/v3/')) return youtubeFixture(u);
  if (u.hostname === 'itunes.apple.com' && u.pathname === '/search') {
    const term = (p.get('term') ?? '').trim();
    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    const results = SONGS.filter((s) => words.every((w) => matches(s, w))).map(toItunes);
    return { status: 200, body: { resultCount: results.length, results } };
  }
  if (u.hostname === 'itunes.apple.com' && u.pathname === '/lookup') {
    const ids = (p.get('id') ?? '').split(',');
    const results = SONGS.filter((s) => ids.includes(String(s.id))).map(toItunes);
    return { status: 200, body: { resultCount: results.length, results } };
  }
  if (u.hostname === 'itunes.apple.com' && /^\/[a-z]{2}\/rss\/topsongs\//.test(u.pathname)) {
    return {
      status: 200,
      body: {
        feed: {
          entry: SONGS.map((s) => ({
            'im:name': { label: s.title },
            'im:artist': { label: s.artist },
            'im:image': [{ label: art(s.colors[0], s.colors[1], s.album.split(' ')[0]!) }],
            id: { label: `https://music.apple.com/us/song/${s.id}`, attributes: { 'im:id': String(s.id) } },
            category: { attributes: { label: s.genre } },
          })),
        },
      },
    };
  }
  if (u.hostname === 'rss.applemarketingtools.com') {
    return { status: 200, body: { feed: { title: 'Top Songs', results: SONGS.map(toRss) } } };
  }
  if (u.hostname === 'lrclib.net' && u.pathname === '/api/get') {
    const s = SONGS.find(
      (x) =>
        toLrclib(x).trackName.toLowerCase() === (p.get('track_name') ?? '').toLowerCase().replace(/\s*\(feat\.[^)]*\)/, '') &&
        x.artist.toLowerCase() === (p.get('artist_name') ?? '').toLowerCase(),
    );
    if (!s || (!s.lrc && !s.plain && !s.instrumental)) return { status: 404, body: { code: 404, name: 'TrackNotFound', message: 'Failed to find specified track' } };
    return { status: 200, body: toLrclib(s) };
  }
  if (u.hostname === 'lrclib.net' && u.pathname === '/api/search') {
    const q = (p.get('track_name') ?? p.get('q') ?? '').toLowerCase();
    return { status: 200, body: SONGS.filter((s) => (s.lrc || s.plain || s.instrumental) && s.title.toLowerCase().includes(q)).map(toLrclib) };
  }
  return null;
}

/** HttpClient that serves fixtures (with a little latency) and 404s everything else. */
export function createFixtureHttpClient(latencyMs = 120): HttpClient {
  return {
    async getJson<T>(url: string): Promise<HttpJsonResponse<T>> {
      await new Promise((r) => setTimeout(r, latencyMs));
      const res = fixtureResponse(url);
      return res ? { status: res.status, data: res.body as T } : { status: 404, data: null };
    },
  };
}
