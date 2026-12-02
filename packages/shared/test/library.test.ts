import { describe, expect, it } from 'vitest';
import {
  addToPlaylist,
  applySyncResponse,
  collectChanges,
  createPlaylist,
  deletePlaylist,
  emptyLibrary,
  favoritesList,
  hydrateLibrary,
  isFavorite,
  moveInPlaylist,
  playlistsList,
  prepareForAccountMerge,
  pushRecent,
  removeFromPlaylist,
  toggleFavorite,
  updatePlaylist,
} from '../src/library';
import type { Track } from '../src/types';

const t = (n: number): Track => ({ id: `itunes:${n}`, source: 'itunes', title: `Song ${n}`, artist: 'Artist' });

describe('favorites', () => {
  it('toggles and marks dirty', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    expect(isFavorite(s, 'itunes:1')).toBe(true);
    expect(s.dirty.favorites).toEqual(['itunes:1']);
    s = toggleFavorite(s, t(1), 200);
    expect(isFavorite(s, 'itunes:1')).toBe(false);
    expect(s.favorites['itunes:1']!.deleted).toBe(true);
    expect(s.favorites['itunes:1']!.updatedAt).toBe(200);
    expect(favoritesList(s)).toHaveLength(0);
  });

  it('orders favorites by most recently added', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    s = toggleFavorite(s, t(2), 200);
    expect(favoritesList(s).map((f) => f.id)).toEqual(['itunes:2', 'itunes:1']);
  });

  it('keeps updatedAt monotonic for same-millisecond edits', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    s = toggleFavorite(s, t(1), 100);
    expect(s.favorites['itunes:1']!.updatedAt).toBe(101);
  });
});

describe('playlists', () => {
  it('creates, edits, reorders and deletes', () => {
    const created = createPlaylist(emptyLibrary(), { name: '  Road trip ', tracks: [t(1), t(1), t(2)] }, 10);
    let s = created.state;
    const id = created.playlist.id;
    expect(created.playlist.name).toBe('Road trip');
    expect(created.playlist.tracks.map((x) => x.id)).toEqual(['itunes:1', 'itunes:2']);

    s = addToPlaylist(s, id, t(3), 20);
    s = addToPlaylist(s, id, t(3), 21); // duplicate ignored
    expect(s.playlists[id]!.tracks).toHaveLength(3);
    expect(s.playlists[id]!.updatedAt).toBe(20);

    s = moveInPlaylist(s, id, 2, 0, 30);
    expect(s.playlists[id]!.tracks.map((x) => x.id)).toEqual(['itunes:3', 'itunes:1', 'itunes:2']);

    s = removeFromPlaylist(s, id, 'itunes:1', 40);
    s = updatePlaylist(s, id, { name: 'Night drive', description: 'Late' }, 50);
    expect(s.playlists[id]).toMatchObject({ name: 'Night drive', description: 'Late', updatedAt: 50 });

    s = deletePlaylist(s, id, 60);
    expect(playlistsList(s)).toHaveLength(0);
    expect(s.playlists[id]!.deleted).toBe(true);
    expect(s.dirty.playlists).toEqual([id]);
  });

  it('ignores edits to deleted playlists', () => {
    const { state, playlist } = createPlaylist(emptyLibrary(), { name: 'x' }, 1);
    const deleted = deletePlaylist(state, playlist.id, 2);
    expect(addToPlaylist(deleted, playlist.id, t(1), 3)).toBe(deleted);
  });
});

describe('recents', () => {
  it('dedupes and caps', () => {
    let s = emptyLibrary();
    for (let i = 0; i < 40; i++) s = pushRecent(s, t(i % 35), i);
    expect(s.recents).toHaveLength(30);
    expect(s.recents[0]!.track.id).toBe('itunes:4');
    expect(new Set(s.recents.map((r) => r.track.id)).size).toBe(30);
  });
});

describe('sync merge', () => {
  it('collects dirty entities as changes', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    s = createPlaylist(s, { name: 'A', id: 'p1' }, 110).state;
    const changes = collectChanges(s);
    expect(changes.map((c) => [c.kind, c.id, c.deleted])).toEqual([
      ['favorite', 'itunes:1', false],
      ['playlist', 'p1', false],
    ]);
  });

  it('clears acknowledged dirty entries but keeps ones edited mid-flight', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    s = toggleFavorite(s, t(2), 100);
    const pushed = collectChanges(s);
    s = toggleFavorite(s, t(2), 150); // edited again while syncing
    s = applySyncResponse(s, pushed, [], 7, 999);
    expect(s.dirty.favorites).toEqual(['itunes:2']);
    expect(s.cursor).toBe(7);
    expect(s.lastSyncedAt).toBe(999);
  });

  it('applies newer remote entities and ignores older ones (LWW)', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 500);
    const remoteFav = { id: 'itunes:2', track: t(2), addedAt: 300, updatedAt: 300 };
    s = applySyncResponse(
      s,
      [],
      [
        { kind: 'favorite', id: 'itunes:1', updatedAt: 400, deleted: true, data: null }, // older → ignored
        { kind: 'favorite', id: 'itunes:2', updatedAt: 300, deleted: false, data: remoteFav },
        { kind: 'playlist', id: 'p9', updatedAt: 50, deleted: true, data: null },
      ],
      12,
    );
    expect(isFavorite(s, 'itunes:1')).toBe(true);
    expect(isFavorite(s, 'itunes:2')).toBe(true);
    expect(s.playlists.p9!.deleted).toBe(true);
    expect(playlistsList(s)).toHaveLength(0);
  });

  it('remote overwrite clears local dirty flag', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    s = applySyncResponse(s, [], [{ kind: 'favorite', id: 'itunes:1', updatedAt: 200, deleted: true, data: null }], 3);
    expect(isFavorite(s, 'itunes:1')).toBe(false);
    expect(s.dirty.favorites).toEqual([]);
  });

  it('prepares a guest library for merging into an account', () => {
    let s = toggleFavorite(emptyLibrary(), t(1), 100);
    s = applySyncResponse(s, collectChanges(s), [], 5);
    expect(s.dirty.favorites).toEqual([]);
    s = prepareForAccountMerge(s);
    expect(s.dirty.favorites).toEqual(['itunes:1']);
    expect(s.cursor).toBe(0);
  });

  it('hydrates defensively', () => {
    expect(hydrateLibrary(null)).toEqual(emptyLibrary());
    const h = hydrateLibrary({ favorites: { a: 1 }, cursor: 'x', dirty: { favorites: 'bad' } });
    expect(h.cursor).toBe(0);
    expect(h.dirty.favorites).toEqual([]);
  });
});
