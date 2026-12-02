/**
 * "Open in …" links to the big streaming services. These are plain search
 * or store links. They need no account or API key, and the official app
 * opens when it's installed (universal / app links).
 */
import { cleanArtist, cleanTitle } from './music';
import type { Track } from './types';

export type MusicService = 'spotify' | 'youtubeMusic' | 'youtube' | 'appleMusic';

export const musicServices: Record<MusicService, { name: string; color: string }> = {
  spotify: { name: 'Spotify', color: '#1ED760' },
  youtubeMusic: { name: 'YouTube Music', color: '#FF0033' },
  youtube: { name: 'YouTube', color: '#FF0033' },
  appleMusic: { name: 'Apple Music', color: '#FA2D48' },
};

export const MUSIC_SERVICES = Object.keys(musicServices) as MusicService[];

export function isMusicService(v: unknown): v is MusicService {
  return typeof v === 'string' && v in musicServices;
}

function query(track: Pick<Track, 'title' | 'artist'>): string {
  return `${cleanTitle(track.title)} ${cleanArtist(track.artist)}`.trim();
}

/** A link that opens the track (or a search for it) in the service. */
export function serviceUrl(service: MusicService, track: Track, opts: { youtubeId?: string | null } = {}): string {
  const q = encodeURIComponent(query(track));
  switch (service) {
    case 'spotify':
      return `https://open.spotify.com/search/${q}`;
    case 'youtubeMusic':
      return opts.youtubeId ? `https://music.youtube.com/watch?v=${opts.youtubeId}` : `https://music.youtube.com/search?q=${q}`;
    case 'youtube':
      return opts.youtubeId ? `https://www.youtube.com/watch?v=${opts.youtubeId}` : `https://www.youtube.com/results?search_query=${q}`;
    case 'appleMusic':
      return track.source === 'itunes' && track.storeUrl ? track.storeUrl : `https://music.apple.com/search?term=${q}`;
  }
}
