import { describe, expect, it } from 'vitest';
import { createFixtureHttpClient } from '../src/fixtures';
import type { HttpClient } from '../src/http';
import { artworkAt, cleanArtist, cleanTitle, MusicApi, scoreLyricMatch, trackFromItunes } from '../src/music';

describe('helpers', () => {
  it('upsizes mzstatic artwork', () => {
    expect(artworkAt('https://is1-ssl.mzstatic.com/image/thumb/Music/x/100x100bb.jpg', 600)).toBe(
      'https://is1-ssl.mzstatic.com/image/thumb/Music/x/600x600bb.jpg',
    );
    expect(artworkAt(undefined, 600)).toBeUndefined();
  });

  it('cleans titles and artists for lyric matching', () => {
    expect(cleanTitle('Golden Hour Freeway (feat. Nova Reyes)')).toBe('Golden Hour Freeway');
    expect(cleanTitle('Old Song - Remastered 2011')).toBe('Old Song');
    expect(cleanTitle('Tune [Live at Somewhere]')).toBe('Tune');
    expect(cleanArtist('Sunset Arcade & Nova Reyes')).toBe('Sunset Arcade');
    expect(cleanArtist('Alpha, Beta')).toBe('Alpha');
  });

  it('maps iTunes results', () => {
    const track = trackFromItunes({
      trackId: 42,
      trackName: 'T',
      artistName: 'A',
      collectionName: 'C',
      artworkUrl100: 'https://x/100x100bb.jpg',
      trackTimeMillis: 1000,
      releaseDate: '2020-05-01T00:00:00Z',
      trackExplicitness: 'explicit',
    });
    expect(track).toMatchObject({ id: 'itunes:42', title: 'T', artist: 'A', album: 'C', releaseYear: 2020, explicit: true });
    expect(trackFromItunes({ trackName: 'no id' })).toBeNull();
  });

  it('scores lyric candidates by title, artist and duration', () => {
    const track = { id: 'x', source: 'itunes' as const, title: 'Neon Harbor', artist: 'The Midnight Static', durationMs: 214000 };
    const good = scoreLyricMatch(track, { id: 1, trackName: 'Neon Harbor', artistName: 'The Midnight Static', duration: 214, syncedLyrics: '[00:01.00]x' });
    const wrongLength = scoreLyricMatch(track, { id: 2, trackName: 'Neon Harbor', artistName: 'The Midnight Static', duration: 300 });
    const other = scoreLyricMatch(track, { id: 3, trackName: 'Different', artistName: 'Someone' });
    expect(good).toBeGreaterThan(wrongLength);
    expect(other).toBe(-1);
  });
});

describe('MusicApi (fixtures)', () => {
  const api = new MusicApi({ http: createFixtureHttpClient(0) });

  it('searches songs', async () => {
    const results = await api.search('harbor');
    expect(results[0]).toMatchObject({ title: 'Neon Harbor', artist: 'The Midnight Static', durationMs: 214000 });
  });

  it('returns the chart enriched with durations', async () => {
    const top = await api.topSongs({ limit: 10 });
    expect(top.length).toBeGreaterThan(5);
    expect(top[0]!.durationMs).toBe(214000);
  });

  it('fetches synced lyrics via exact match', async () => {
    const [track] = await api.search('Neon Harbor');
    const lyrics = await api.lyrics(track!);
    expect(lyrics.source).toBe('lrclib');
    expect(lyrics.synced?.[1]).toEqual({ time: 12400, text: 'Streetlights hum a borrowed tune' });
    expect(lyrics.plain).toContain('neon harbor');
  });

  it('falls back to fuzzy search for decorated titles', async () => {
    const [track] = await api.search('Golden Hour');
    const lyrics = await api.lyrics(track!);
    expect(lyrics.plain).toContain('Golden hour on the freeway');
    expect(lyrics.synced).toBeNull();
  });

  it('reports instrumental and missing lyrics', async () => {
    const [instrumental] = await api.search('Afterglow');
    expect((await api.lyrics(instrumental!)).instrumental).toBe(true);
    const [none] = await api.search('Cartographer');
    expect((await api.lyrics(none!)).source).toBe('none');
  });

  it('caches lyrics per track', async () => {
    let calls = 0;
    const counting: HttpClient = {
      getJson: async (url, opts) => {
        calls++;
        return createFixtureHttpClient(0).getJson(url, opts);
      },
    };
    const cachedApi = new MusicApi({ http: counting });
    const [track] = await cachedApi.search('Paper Planets');
    const before = calls;
    await cachedApi.lyrics(track!);
    const mid = calls;
    await cachedApi.lyrics(track!);
    expect(mid).toBeGreaterThan(before);
    expect(calls).toBe(mid);
  });

  it('throws on iTunes failures', async () => {
    const failing = new MusicApi({ http: { getJson: async () => ({ status: 503, data: null }) } });
    await expect(failing.search('x')).rejects.toThrow(/503/);
  });
});

describe('charts fallback', () => {
  it('uses the legacy iTunes top-songs feed when Apple Music RSS fails', async () => {
    const fixtures = createFixtureHttpClient(0);
    const urls: string[] = [];
    const http: HttpClient = {
      getJson(url, opts) {
        urls.push(url);
        if (url.includes('rss.applemarketingtools.com')) return Promise.reject(new Error('Network request failed'));
        return fixtures.getJson(url, opts);
      },
    };
    const api = new MusicApi({ http, country: 'US' });
    const chart = await api.topSongs({ limit: 5 });
    expect(chart[0]?.title).toBe('Neon Harbor');
    expect(chart[0]?.id).toBe('itunes:900000001');
    expect(chart[0]?.durationMs).toBe(214_000); // enriched via lookup
    expect(urls.some((u) => u.includes('itunes.apple.com/us/rss/topsongs/limit=5/json'))).toBe(true);
  });

  it('still throws when both feeds fail', async () => {
    const http: HttpClient = { getJson: async () => ({ status: 503, data: null }) };
    await expect(new MusicApi({ http }).topSongs()).rejects.toThrow();
  });
});
