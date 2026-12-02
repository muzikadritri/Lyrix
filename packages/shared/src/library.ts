import type { Favorite, LibraryState, Playlist, RecentItem, SyncChange, Track } from './types';

export const MAX_RECENTS = 30;

export function emptyLibrary(): LibraryState {
  return {
    favorites: {},
    playlists: {},
    recents: [],
    dirty: { favorites: [], playlists: [] },
    cursor: 0,
    lastSyncedAt: null,
  };
}

/** Generate a RFC4122 v4 id (uses crypto.randomUUID when the runtime has it). */
export function createId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function markDirty(state: LibraryState, kind: 'favorites' | 'playlists', id: string): LibraryState['dirty'] {
  const list = state.dirty[kind];
  return list.includes(id) ? state.dirty : { ...state.dirty, [kind]: [...list, id] };
}

/** Monotonic timestamp so two edits in the same ms still order correctly. */
function bump(prev: number | undefined, now: number): number {
  return prev !== undefined && now <= prev ? prev + 1 : now;
}

/* -------------------------------- Selectors ------------------------------- */

export function isFavorite(state: LibraryState, trackId: string): boolean {
  const f = state.favorites[trackId];
  return Boolean(f && !f.deleted);
}

export function favoritesList(state: LibraryState): Favorite[] {
  return Object.values(state.favorites)
    .filter((f) => !f.deleted)
    .sort((a, b) => b.addedAt - a.addedAt);
}

export function playlistsList(state: LibraryState): Playlist[] {
  return Object.values(state.playlists)
    .filter((p) => !p.deleted)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getPlaylist(state: LibraryState, id: string): Playlist | undefined {
  const p = state.playlists[id];
  return p && !p.deleted ? p : undefined;
}

export function playlistsContaining(state: LibraryState, trackId: string): Playlist[] {
  return playlistsList(state).filter((p) => p.tracks.some((t) => t.id === trackId));
}

export function pendingChangeCount(state: LibraryState): number {
  return state.dirty.favorites.length + state.dirty.playlists.length;
}

/* -------------------------------- Mutations ------------------------------- */

export function setFavorite(state: LibraryState, track: Track, favorite: boolean, now = Date.now()): LibraryState {
  const prev = state.favorites[track.id];
  if (favorite && prev && !prev.deleted) return state;
  if (!favorite && (!prev || prev.deleted)) return state;
  const next: Favorite = favorite
    ? { id: track.id, track, addedAt: now, updatedAt: bump(prev?.updatedAt, now) }
    : { ...prev!, deleted: true, updatedAt: bump(prev?.updatedAt, now) };
  return {
    ...state,
    favorites: { ...state.favorites, [track.id]: next },
    dirty: markDirty(state, 'favorites', track.id),
  };
}

export function toggleFavorite(state: LibraryState, track: Track, now = Date.now()): LibraryState {
  return setFavorite(state, track, !isFavorite(state, track.id), now);
}

export function createPlaylist(
  state: LibraryState,
  input: { name: string; description?: string; tracks?: Track[]; id?: string },
  now = Date.now(),
): { state: LibraryState; playlist: Playlist } {
  const playlist: Playlist = {
    id: input.id ?? createId(),
    name: input.name.trim() || 'Untitled playlist',
    description: input.description?.trim() || undefined,
    tracks: dedupeById(input.tracks ?? []),
    createdAt: now,
    updatedAt: now,
  };
  return {
    playlist,
    state: {
      ...state,
      playlists: { ...state.playlists, [playlist.id]: playlist },
      dirty: markDirty(state, 'playlists', playlist.id),
    },
  };
}

function editPlaylist(
  state: LibraryState,
  id: string,
  edit: (p: Playlist) => Playlist | null,
  now: number,
): LibraryState {
  const prev = state.playlists[id];
  if (!prev || prev.deleted) return state;
  const edited = edit(prev);
  if (!edited) return state;
  const next = { ...edited, updatedAt: bump(prev.updatedAt, now) };
  return {
    ...state,
    playlists: { ...state.playlists, [id]: next },
    dirty: markDirty(state, 'playlists', id),
  };
}

export function updatePlaylist(
  state: LibraryState,
  id: string,
  patch: { name?: string; description?: string },
  now = Date.now(),
): LibraryState {
  return editPlaylist(
    state,
    id,
    (p) => ({
      ...p,
      name: patch.name !== undefined ? patch.name.trim() || p.name : p.name,
      description: patch.description !== undefined ? patch.description.trim() || undefined : p.description,
    }),
    now,
  );
}

export function deletePlaylist(state: LibraryState, id: string, now = Date.now()): LibraryState {
  return editPlaylist(state, id, (p) => ({ ...p, deleted: true, tracks: [] }), now);
}

export function addToPlaylist(state: LibraryState, id: string, track: Track, now = Date.now()): LibraryState {
  return editPlaylist(
    state,
    id,
    (p) => (p.tracks.some((t) => t.id === track.id) ? null : { ...p, tracks: [...p.tracks, track] }),
    now,
  );
}

export function removeFromPlaylist(state: LibraryState, id: string, trackId: string, now = Date.now()): LibraryState {
  return editPlaylist(
    state,
    id,
    (p) => (p.tracks.some((t) => t.id === trackId) ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : null),
    now,
  );
}

export function moveInPlaylist(state: LibraryState, id: string, from: number, to: number, now = Date.now()): LibraryState {
  return editPlaylist(
    state,
    id,
    (p) => {
      if (from === to || from < 0 || to < 0 || from >= p.tracks.length || to >= p.tracks.length) return null;
      const tracks = [...p.tracks];
      const [moved] = tracks.splice(from, 1);
      tracks.splice(to, 0, moved!);
      return { ...p, tracks };
    },
    now,
  );
}

export function pushRecent(state: LibraryState, track: Track, now = Date.now()): LibraryState {
  const recents: RecentItem[] = [{ track, viewedAt: now }, ...state.recents.filter((r) => r.track.id !== track.id)].slice(
    0,
    MAX_RECENTS,
  );
  return { ...state, recents };
}

export function clearRecents(state: LibraryState): LibraryState {
  return { ...state, recents: [] };
}

function dedupeById(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
}

/* ---------------------------------- Sync ---------------------------------- */

/** Local edits that still need to reach the server. */
export function collectChanges(state: LibraryState): SyncChange[] {
  const changes: SyncChange[] = [];
  for (const id of state.dirty.favorites) {
    const f = state.favorites[id];
    if (f) changes.push({ kind: 'favorite', id, updatedAt: f.updatedAt, deleted: Boolean(f.deleted), data: f.deleted ? null : f });
  }
  for (const id of state.dirty.playlists) {
    const p = state.playlists[id];
    if (p) changes.push({ kind: 'playlist', id, updatedAt: p.updatedAt, deleted: Boolean(p.deleted), data: p.deleted ? null : p });
  }
  return changes;
}

/**
 * Apply a server response. Remote entities win only when newer
 * (last-write-wins on `updatedAt`). Local entities that were pushed and have
 * not been edited again since are no longer dirty.
 */
export function applySyncResponse(
  state: LibraryState,
  pushed: SyncChange[],
  remote: SyncChange[],
  cursor: number,
  now = Date.now(),
): LibraryState {
  const favorites = { ...state.favorites };
  const playlists = { ...state.playlists };
  // Ids where the server copy replaced ours — they are no longer dirty.
  const overwritten = { favorite: new Set<string>(), playlist: new Set<string>() };

  for (const change of remote) {
    if (change.kind === 'favorite') {
      const local = favorites[change.id];
      if (local && local.updatedAt >= change.updatedAt) continue;
      overwritten.favorite.add(change.id);
      if (change.deleted || !change.data) {
        favorites[change.id] = local
          ? { ...local, deleted: true, updatedAt: change.updatedAt }
          : tombstoneFavorite(change.id, change.updatedAt);
      } else {
        favorites[change.id] = { ...(change.data as Favorite), deleted: false, updatedAt: change.updatedAt };
      }
    } else if (change.kind === 'playlist') {
      const local = playlists[change.id];
      if (local && local.updatedAt >= change.updatedAt) continue;
      overwritten.playlist.add(change.id);
      if (change.deleted || !change.data) {
        playlists[change.id] = {
          ...(local ?? { id: change.id, name: '', tracks: [], createdAt: change.updatedAt }),
          tracks: [],
          deleted: true,
          updatedAt: change.updatedAt,
        };
      } else {
        playlists[change.id] = { ...(change.data as Playlist), deleted: false, updatedAt: change.updatedAt };
      }
    }
  }

  const acknowledged = (kind: 'favorite' | 'playlist', id: string) => {
    if (overwritten[kind].has(id)) return true;
    const sent = pushed.find((c) => c.kind === kind && c.id === id);
    if (!sent) return false;
    const current = kind === 'favorite' ? favorites[id] : playlists[id];
    return !current || current.updatedAt <= sent.updatedAt;
  };

  return {
    ...state,
    favorites,
    playlists,
    dirty: {
      favorites: state.dirty.favorites.filter((id) => !acknowledged('favorite', id)),
      playlists: state.dirty.playlists.filter((id) => !acknowledged('playlist', id)),
    },
    cursor: Math.max(state.cursor, cursor),
    lastSyncedAt: now,
  };
}

function tombstoneFavorite(id: string, updatedAt: number): Favorite {
  return {
    id,
    updatedAt,
    deleted: true,
    addedAt: updatedAt,
    track: { id, source: 'itunes', title: '', artist: '' },
  };
}

/**
 * When a guest signs in, everything local is marked dirty so it is merged
 * into the account (and the cursor resets so the account's data comes down).
 */
export function prepareForAccountMerge(state: LibraryState): LibraryState {
  return {
    ...state,
    cursor: 0,
    lastSyncedAt: null,
    dirty: {
      favorites: Object.keys(state.favorites),
      playlists: Object.keys(state.playlists),
    },
  };
}

/** On sign-out, keep a clean local copy but forget server bookkeeping. */
export function detachFromAccount(state: LibraryState): LibraryState {
  return { ...state, cursor: 0, lastSyncedAt: null, dirty: { favorites: [], playlists: [] } };
}

/** Defensive parse of persisted library JSON. */
export function hydrateLibrary(raw: unknown): LibraryState {
  const base = emptyLibrary();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<LibraryState>;
  return {
    favorites: r.favorites && typeof r.favorites === 'object' ? r.favorites : base.favorites,
    playlists: r.playlists && typeof r.playlists === 'object' ? r.playlists : base.playlists,
    recents: Array.isArray(r.recents) ? r.recents.slice(0, MAX_RECENTS) : base.recents,
    dirty: {
      favorites: Array.isArray(r.dirty?.favorites) ? r.dirty!.favorites : [],
      playlists: Array.isArray(r.dirty?.playlists) ? r.dirty!.playlists : [],
    },
    cursor: typeof r.cursor === 'number' ? r.cursor : 0,
    lastSyncedAt: typeof r.lastSyncedAt === 'number' ? r.lastSyncedAt : null,
  };
}
