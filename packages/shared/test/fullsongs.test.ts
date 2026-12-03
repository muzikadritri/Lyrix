import { describe, expect, it } from 'vitest';
import { LyrixCore } from '../src/core';
import { createFixtureHttpClient, FIXTURE_YOUTUBE_KEYS } from '../src/fixtures';
import type { HttpClient } from '../src/http';
import { normalizeText } from '../src/music';
import {
  musicHint,
  nowPlayingPosition,
  normalizeNowPlaying,
  pickTrackForNowPlaying,
  sameNowPlaying,
  trackFromNowPlaying,
  type NowPlaying,
} from '../src/nowplaying';
import { serviceUrl } from '../src/services';
import { hydrateSettings, type KeyValueStorage } from '../src/store';
import type { Track } from '../src/types';
import {
  cleanVideoTitle,
  decodeEntities,
  parseIsoDuration,
  parseYouTubeId,
  pickBestVideo,
  rememberMatch,
  scoreVideoMatch,
  YouTubeApi,
  YouTubeError,
  youtubeEmbedUrl,
  youTubeErrorFrom,
  youtubePlayerErrorMessage,
  type YouTubeVideo,
} from '../src/youtube';

const track: Track = {
  id: 'itunes:1',
  source: 'itunes',
  title: 'Neon Harbor',
  artist: 'The Midnight Static',
  album: 'Lights Over Water',
  durationMs: 214_000,
};

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(k) {
      return data.get(k) ?? null;
    },
    async setItem(k, v) {
      data.set(k, v);
    },
    async removeItem(k) {
      data.delete(k);
    },
  };
}

function countingHttp(inner: HttpClient): HttpClient & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    getJson(url, opts) {
      urls.push(url);
      return inner.getJson(url, opts);
    },
  };
}

describe('YouTube links', () => {
  it.each([
    ['dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s', 'dQw4w9WgXcQ'],
    ['https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVM', 'dQw4w9WgXcQ'],
    ['youtu.be/dQw4w9WgXcQ?si=abc', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=3', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
  ])('parses %s', (input, id) => {
    expect(parseYouTubeId(input)).toBe(id);
  });

  it('rejects non-YouTube input', () => {
    expect(parseYouTubeId('https://evil.example/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseYouTubeId('https://open.spotify.com/track/abc')).toBeNull();
    expect(parseYouTubeId('hello')).toBeNull();
    expect(parseYouTubeId('https://www.youtube.com/watch?v=short')).toBeNull();
  });

  it('builds embed URLs for the official player', () => {
    const url = new URL(youtubeEmbedUrl('dQw4w9WgXcQ', { origin: 'http://tauri.localhost', autoplay: true, startMs: 42_500 }));
    expect(url.hostname).toBe('www.youtube-nocookie.com');
    expect(url.pathname).toBe('/embed/dQw4w9WgXcQ');
    expect(url.searchParams.get('enablejsapi')).toBe('1');
    expect(url.searchParams.get('origin')).toBe('http://tauri.localhost');
    expect(url.searchParams.get('start')).toBe('42');
    expect(url.searchParams.get('playsinline')).toBe('1');
  });
});

describe('YouTube player errors', () => {
  it('explains the IFrame API error codes', () => {
    expect(youtubePlayerErrorMessage(150)).toBe(youtubePlayerErrorMessage(101));
    expect(youtubePlayerErrorMessage(150)).toMatch(/owner/);
    expect(youtubePlayerErrorMessage(153)).toMatch(/configuration/);
    expect(youtubePlayerErrorMessage(-1)).toMatch(/connection/);
    expect(youtubePlayerErrorMessage(999)).toMatch(/error 999/);
  });
});

describe('YouTube helpers', () => {
  it('parses ISO 8601 durations', () => {
    expect(parseIsoDuration('PT3M34S')).toBe(214_000);
    expect(parseIsoDuration('PT1H2M3S')).toBe(3_723_000);
    expect(parseIsoDuration('PT45S')).toBe(45_000);
    expect(parseIsoDuration('P0D')).toBeUndefined();
    expect(parseIsoDuration('nonsense')).toBeUndefined();
  });

  it('decodes HTML entities in search titles', () => {
    expect(decodeEntities('Don&#39;t Stop &amp; Go &quot;Now&quot;')).toBe('Don\'t Stop & Go "Now"');
  });

  it('strips video decorations from titles', () => {
    expect(cleanVideoTitle('Neon Harbor (Official Music Video)')).toBe('Neon Harbor');
    expect(cleanVideoTitle('Neon Harbor [Official Audio]')).toBe('Neon Harbor');
    expect(cleanVideoTitle('Neon Harbor (Lyrics)')).toBe('Neon Harbor');
    expect(cleanVideoTitle('Neon Harbor | Official Visualizer')).toBe('Neon Harbor');
    expect(cleanVideoTitle('Neon Harbor (feat. X) [HD]')).toBe('Neon Harbor (feat. X)');
  });

  it('normalizes text in any script', () => {
    expect(normalizeText('Beyoncé – Déjà Vu!')).toBe('beyonce deja vu');
    expect(normalizeText('Кино — Группа крови')).toBe('кино группа крови');
    expect(normalizeText('米津玄師「Lemon」')).toBe('米津玄師 lemon');
    expect(normalizeText('Кино')).not.toBe(normalizeText('Звери'));
  });
});

describe('video matching', () => {
  const v = (over: Partial<YouTubeVideo>): YouTubeVideo => ({
    id: 'aaaaaaaaaaa',
    title: 'Neon Harbor',
    channel: 'The Midnight Static - Topic',
    durationMs: 214_400,
    embeddable: true,
    ...over,
  });

  it('prefers the album audio (Topic art track) over the music video and live versions', () => {
    const topic = v({ id: 'topicxxxxxx' });
    const mv = v({ id: 'musicvideox', title: 'The Midnight Static - Neon Harbor (Official Video)', channel: 'TheMidnightStaticVEVO', durationMs: 252_000 });
    const live = v({ id: 'livexxxxxxx', title: 'Neon Harbor (Live at the Roundhouse)', channel: 'The Midnight Static', durationMs: 235_000 });
    expect(scoreVideoMatch(track, topic)).toBeGreaterThan(scoreVideoMatch(track, mv));
    expect(scoreVideoMatch(track, mv)).toBeGreaterThan(scoreVideoMatch(track, live));
    expect(pickBestVideo(track, [live, mv, topic])?.id).toBe('topicxxxxxx');
  });

  it('accepts an official video when it is the only good result', () => {
    const mv = v({ id: 'musicvideox', title: 'The Midnight Static - Neon Harbor (Official Video)', channel: 'TheMidnightStaticVEVO', durationMs: 220_000 });
    expect(pickBestVideo(track, [mv])?.id).toBe('musicvideox');
  });

  it('rejects other songs, covers, karaoke, non-embeddable and region-blocked videos', () => {
    expect(scoreVideoMatch(track, v({ title: 'Paper Planets' }))).toBeLessThan(0);
    expect(pickBestVideo(track, [v({ title: 'Neon Harbor (Karaoke Version)', channel: 'Sing King', durationMs: 214_000 })])).toBeNull();
    expect(pickBestVideo(track, [v({ title: 'Neon Harbor - acoustic cover', channel: 'Some Fan' })])).toBeNull();
    expect(scoreVideoMatch(track, v({ embeddable: false }))).toBeLessThan(0);
    expect(scoreVideoMatch(track, v({ blockedIn: ['DE'] }), 'de')).toBeLessThan(0);
    expect(scoreVideoMatch(track, v({ allowedIn: ['US'] }), 'DE')).toBeLessThan(0);
    expect(scoreVideoMatch(track, v({ allowedIn: ['US'] }), 'US')).toBeGreaterThan(0);
  });

  it('keeps a remix when the track itself is the remix', () => {
    const remixTrack = { ...track, title: 'Neon Harbor (Remix)', durationMs: undefined };
    expect(scoreVideoMatch(remixTrack, v({ title: 'Neon Harbor (Remix)' }))).toBeGreaterThan(40);
  });
});

describe('YouTubeApi', () => {
  const api = (key: string, http = createFixtureHttpClient(0)) => new YouTubeApi({ http, getApiKey: () => key, getCountry: () => 'US' });

  it('finds the Topic art track with search + video details', async () => {
    const http = countingHttp(createFixtureHttpClient(0));
    const video = await api(FIXTURE_YOUTUBE_KEYS.valid, http).findForTrack(track);
    expect(video?.id).toMatch(/^LyrixTopic/);
    expect(video?.durationMs).toBe(214_000);
    expect(http.urls).toHaveLength(2);
    expect(http.urls[0]).toContain('/youtube/v3/search?');
    expect(http.urls[0]).toContain('videoCategoryId=10');
    expect(http.urls[0]).toContain('regionCode=US');
    expect(http.urls[1]).toContain('/youtube/v3/videos?');
  });

  it('reports a missing, invalid or exhausted key', async () => {
    await expect(api('').findForTrack(track)).rejects.toMatchObject({ code: 'no_key' });
    await expect(api(FIXTURE_YOUTUBE_KEYS.invalid).testKey(FIXTURE_YOUTUBE_KEYS.invalid)).rejects.toMatchObject({ code: 'invalid_key' });
    await expect(api(FIXTURE_YOUTUBE_KEYS.quota).findForTrack(track)).rejects.toMatchObject({ code: 'quota' });
  });

  it('maps Google error shapes', () => {
    expect(youTubeErrorFrom(403, { error: { errors: [{ reason: 'accessNotConfigured' }], message: 'YouTube Data API v3 has not been used in project 1' } }).code).toBe('api_disabled');
    expect(youTubeErrorFrom(400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.', details: [{ reason: 'API_KEY_INVALID' }] } }).code).toBe('invalid_key');
    expect(youTubeErrorFrom(403, { error: { errors: [{ reason: 'dailyLimitExceeded' }] } }).code).toBe('quota');
    expect(youTubeErrorFrom(500, null)).toBeInstanceOf(YouTubeError);
  });

  it('turns transport failures into network errors', async () => {
    const broken: HttpClient = { getJson: () => Promise.reject(new Error('ECONNRESET')) };
    await expect(api('k', broken).findForTrack(track)).rejects.toMatchObject({ code: 'network' });
  });
});

describe('LyrixCore full songs', () => {
  async function makeCore(key: string = FIXTURE_YOUTUBE_KEYS.valid) {
    const storage = memoryStorage();
    const http = countingHttp(createFixtureHttpClient(0));
    const core = new LyrixCore({ storage, http, defaultSettings: { youtubeApiKey: key } });
    await core.init();
    return { core, storage, http };
  }

  it('finds a video once and remembers it (persisted)', async () => {
    const { core, storage, http } = await makeCore();
    const first = await core.findYouTubeVideo(track);
    expect(first?.videoId).toMatch(/^LyrixTopic/);
    const calls = http.urls.length;
    const again = await core.findYouTubeVideo(track);
    expect(again?.videoId).toBe(first?.videoId);
    expect(http.urls.length).toBe(calls);
    await core.flush();
    expect(JSON.parse(storage.data.get('lyrix.youtube.v1')!)[track.id].videoId).toBe(first?.videoId);
    core.dispose();
  });

  it('uses the built-in key when the user has none; the user’s own key wins', async () => {
    const make = (own: string, builtIn?: string) =>
      new LyrixCore({ storage: memoryStorage(), http: createFixtureHttpClient(0), defaultSettings: { youtubeApiKey: own }, builtInYouTubeApiKey: builtIn });

    const shipped = make('', FIXTURE_YOUTUBE_KEYS.valid);
    await shipped.init();
    expect(shipped.youtube.hasKey).toBe(true);
    expect((await shipped.findYouTubeVideo(track))?.videoId).toMatch(/^LyrixTopic/);
    shipped.dispose();

    const own = make(FIXTURE_YOUTUBE_KEYS.valid, FIXTURE_YOUTUBE_KEYS.quota);
    await own.init();
    expect((await own.findYouTubeVideo(track))?.videoId).toMatch(/^LyrixTopic/);
    own.dispose();

    const none = make('');
    await none.init();
    expect(none.youtube.hasKey).toBe(false);
    await expect(none.findYouTubeVideo(track)).rejects.toMatchObject({ code: 'no_key' });
    none.dispose();
  });

  it('remembers "not found" too, so quota is not wasted', async () => {
    const { core, http } = await makeCore();
    const unknown: Track = { ...track, id: 'itunes:404', title: 'Nothing Like This', artist: 'Nobody' };
    expect(await core.findYouTubeVideo(unknown)).toBeNull();
    const calls = http.urls.length;
    expect(await core.findYouTubeVideo(unknown)).toBeNull();
    expect(http.urls.length).toBe(calls);
    core.dispose();
  });

  it('plays pasted links without a key and never overwrites them', async () => {
    const { core, http } = await makeCore('');
    const m = core.setYouTubeLink(track, 'https://youtu.be/dQw4w9WgXcQ');
    expect(m).toMatchObject({ videoId: 'dQw4w9WgXcQ', manual: true });
    expect((await core.findYouTubeVideo(track, { force: true }))?.videoId).toBe('dQw4w9WgXcQ');
    expect(http.urls.filter((u) => u.includes('googleapis'))).toHaveLength(0);
    expect(() => core.setYouTubeLink(track, 'not a link')).toThrow(YouTubeError);
    core.clearYouTubeMatch(track.id);
    expect(core.youtubeMatchFor(track.id)).toBeUndefined();
    core.dispose();
  });

  it('tests keys', async () => {
    const { core } = await makeCore('');
    expect((await core.testYouTubeKey(FIXTURE_YOUTUBE_KEYS.valid)).ok).toBe(true);
    expect((await core.testYouTubeKey(FIXTURE_YOUTUBE_KEYS.invalid)).ok).toBe(false);
    core.dispose();
  });

  it('evicts the oldest automatic matches beyond the cap, never manual ones', () => {
    let m = {};
    m = rememberMatch(m, 'manual', { videoId: 'dQw4w9WgXcQ', manual: true, matchedAt: 1 }, 2);
    m = rememberMatch(m, 'a', { videoId: null, matchedAt: 2 }, 2);
    m = rememberMatch(m, 'b', { videoId: null, matchedAt: 3 }, 2);
    expect(Object.keys(m).sort()).toEqual(['b', 'manual']);
  });
});

describe('now playing (Spotify, browsers)', () => {
  const base: NowPlaying = {
    app: 'Spotify',
    appId: 'Spotify.exe',
    title: 'Neon Harbor',
    artist: 'The Midnight Static',
    album: 'Lights Over Water',
    durationMs: 214_000,
    positionMs: 40_000,
    sampledAt: 1_000_000,
    playing: true,
  };

  it('extrapolates the position while playing and clamps it', () => {
    expect(nowPlayingPosition(base, 1_002_500)).toBe(42_500);
    expect(nowPlayingPosition({ ...base, playing: false }, 1_002_500)).toBe(40_000);
    expect(nowPlayingPosition(base, 1_000_000 + 999_999)).toBe(214_000);
  });

  it('cleans what browsers report for YouTube and YouTube Music', () => {
    expect(normalizeNowPlaying({ title: 'The Midnight Static - Neon Harbor (Official Video)', artist: 'TheMidnightStaticVEVO' })).toEqual({
      title: 'Neon Harbor',
      artist: 'The Midnight Static',
      album: undefined,
    });
    expect(normalizeNowPlaying({ title: 'Neon Harbor', artist: 'The Midnight Static - Topic' }).artist).toBe('The Midnight Static');
    // A dash inside a real title stays when the artist is a real artist
    expect(normalizeNowPlaying({ title: 'Love - Live Forever', artist: 'Juniper Vale' }).title).toBe('Love - Live Forever');
  });

  it('matches catalog tracks and falls back to the media session', () => {
    const other: Track = { ...track, id: 'itunes:2', title: 'Neon Harbor', artist: 'Someone Else', durationMs: 180_000 };
    expect(pickTrackForNowPlaying(base, [other, track])?.id).toBe('itunes:1');
    expect(pickTrackForNowPlaying(base, [other])).toBeNull();
    const ext = trackFromNowPlaying(base);
    expect(ext.source).toBe('external');
    expect(ext.id).toBe('ext:the-midnight-static|neon-harbor');
    expect(sameNowPlaying(base, { ...base, positionMs: 99 })).toBe(true);
    expect(sameNowPlaying(base, { ...base, title: 'Paper Planets' })).toBe(false);
  });

  it('resolves to a catalog track through the core', async () => {
    const core = new LyrixCore({ storage: memoryStorage(), http: createFixtureHttpClient(0) });
    await core.init();
    const t = await core.resolveNowPlaying({ ...base, title: 'Neon Harbor - Remastered 2025' });
    expect(t.source).toBe('itunes');
    expect(t.title).toBe('Neon Harbor');
    const unknown = await core.resolveNowPlaying({ ...base, title: 'Unreleased Demo', artist: 'Garage Band' });
    expect(unknown.source).toBe('external');
    core.dispose();
  });
});

describe('musicHint', () => {
  const np = { app: 'Firefox', appId: '308046B0AF4A39CB', album: undefined as string | undefined, durationMs: 200_000 as number | undefined };
  it('follows music apps and anything with an album', () => {
    expect(musicHint({ ...np, app: 'Spotify', appId: 'Spotify.exe' })).toBe(true);
    expect(musicHint({ ...np, album: 'Lights Over Water' })).toBe(true);
  });
  it('skips anything longer than a song (a vlog, a podcast)', () => {
    expect(musicHint({ ...np, durationMs: 53 * 60_000 + 22_000 })).toBe(false);
    expect(musicHint({ ...np, app: 'Spotify', appId: 'Spotify.exe', durationMs: 90 * 60_000 })).toBe(false);
  });
  it('leaves a short browser video to the catalog', () => {
    expect(musicHint(np)).toBeUndefined();
    expect(musicHint({ ...np, durationMs: undefined })).toBeUndefined();
  });
});

describe('open in …', () => {
  it('links to each service without any API', () => {
    expect(serviceUrl('spotify', track)).toBe('https://open.spotify.com/search/Neon%20Harbor%20The%20Midnight%20Static');
    expect(serviceUrl('youtubeMusic', track)).toBe('https://music.youtube.com/search?q=Neon%20Harbor%20The%20Midnight%20Static');
    expect(serviceUrl('youtubeMusic', track, { youtubeId: 'dQw4w9WgXcQ' })).toBe('https://music.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(serviceUrl('appleMusic', { ...track, storeUrl: 'https://music.apple.com/us/song/1' })).toBe('https://music.apple.com/us/song/1');
    expect(serviceUrl('appleMusic', { ...track, source: 'external' })).toContain('music.apple.com/search?term=');
  });
});

describe('settings for full songs', () => {
  it('has safe defaults and repairs bad values', () => {
    const s = hydrateSettings({ openIn: 'napster', youtubeApiKey: '  abc  ', fullSongs: 'yes', followNowPlaying: undefined });
    expect(s.openIn).toBe('spotify');
    expect(s.youtubeApiKey).toBe('abc');
    expect(s.fullSongs).toBe(true);
    expect(s.followNowPlaying).toBe(true);
  });
});
