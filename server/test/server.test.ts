import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LyrixCore, type KeyValueStorage, type Track } from '@lyrix/shared';
import { createFixtureHttpClient } from '@lyrix/shared/fixtures';
import { createLyrixServer } from '../src/app';

let base = '';
let close: () => Promise<void>;

beforeAll(async () => {
  const { server } = createLyrixServer({ dbFile: ':memory:', jwtSecret: 'test-secret-'.padEnd(40, 'x'), authRateLimit: 1000 });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  close = () => new Promise((r) => server.close(() => r()));
});

afterAll(async () => {
  await close();
});

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

describe('auth', () => {
  it('reports health', async () => {
    const res = await call('GET', '/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, name: 'lyrix-sync' });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('answers CORS preflight', async () => {
    const res = await fetch(`${base}/v1/sync`, { method: 'OPTIONS' });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization');
  });

  it('registers, rejects duplicates and validates input', async () => {
    const ok = await call('POST', '/v1/auth/register', { email: 'Ana@Example.com', password: 'correct horse', displayName: 'Ana' });
    expect(ok.status).toBe(201);
    expect(ok.body.user).toMatchObject({ email: 'ana@example.com', displayName: 'Ana' });
    expect(typeof ok.body.token).toBe('string');

    expect((await call('POST', '/v1/auth/register', { email: 'ana@example.com', password: 'whatever123' })).status).toBe(409);
    expect((await call('POST', '/v1/auth/register', { email: 'nope', password: 'whatever123' })).body.error.code).toBe('invalid_email');
    expect((await call('POST', '/v1/auth/register', { email: 'b@example.com', password: 'short' })).body.error.code).toBe('weak_password');
  });

  it('logs in and rejects bad credentials', async () => {
    const good = await call('POST', '/v1/auth/login', { email: 'ANA@example.com', password: 'correct horse' });
    expect(good.status).toBe(200);
    const me = await call('GET', '/v1/me', undefined, good.body.token);
    expect(me.body.user.email).toBe('ana@example.com');

    expect((await call('POST', '/v1/auth/login', { email: 'ana@example.com', password: 'wrong password' })).status).toBe(401);
    expect((await call('POST', '/v1/auth/login', { email: 'ghost@example.com', password: 'whatever123' })).status).toBe(401);
  });

  it('rejects missing, malformed and tampered tokens', async () => {
    expect((await call('GET', '/v1/me')).status).toBe(401);
    expect((await call('GET', '/v1/me', undefined, 'abc.def.ghi')).status).toBe(401);
    const { body } = await call('POST', '/v1/auth/login', { email: 'ana@example.com', password: 'correct horse' });
    const [h, p, s] = body.token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), sub: 'someone-else' })).toString('base64url');
    expect((await call('GET', '/v1/me', undefined, `${h}.${forged}.${s}`)).status).toBe(401);
  });

  it('updates the profile', async () => {
    const { body } = await call('POST', '/v1/auth/login', { email: 'ana@example.com', password: 'correct horse' });
    const res = await call('PATCH', '/v1/me', { displayName: 'Ana M.' }, body.token);
    expect(res.body.user.displayName).toBe('Ana M.');
  });

  it('returns 404/405/415 for bad requests', async () => {
    expect((await call('GET', '/v1/nothing')).status).toBe(404);
    expect((await call('GET', '/v1/sync')).status).toBe(405);
    const res = await fetch(`${base}/v1/auth/login`, { method: 'POST', body: 'x', headers: { 'Content-Type': 'text/plain' } });
    expect(res.status).toBe(415);
  });
});

describe('sync protocol', () => {
  it('applies last-write-wins and returns changes since a cursor', async () => {
    const { body } = await call('POST', '/v1/auth/register', { email: 'sync@example.com', password: 'password123' });
    const token = body.token as string;
    const fav = { id: 'itunes:1', track: { id: 'itunes:1', source: 'itunes', title: 'A', artist: 'B' }, addedAt: 100, updatedAt: 100 };

    const first = await call('POST', '/v1/sync', { since: 0, changes: [{ kind: 'favorite', id: 'itunes:1', updatedAt: 100, deleted: false, data: fav }] }, token);
    expect(first.status).toBe(200);
    expect(first.body.changes).toHaveLength(1);
    const cursor = first.body.cursor;

    // Older write is ignored.
    await call('POST', '/v1/sync', { since: cursor, changes: [{ kind: 'favorite', id: 'itunes:1', updatedAt: 50, deleted: true, data: null }] }, token);
    const after = await call('POST', '/v1/sync', { since: 0, changes: [] }, token);
    expect(after.body.changes[0]).toMatchObject({ id: 'itunes:1', deleted: false, updatedAt: 100 });

    // Newer tombstone wins and appears after the cursor.
    const del = await call('POST', '/v1/sync', { since: cursor, changes: [{ kind: 'favorite', id: 'itunes:1', updatedAt: 200, deleted: true, data: null }] }, token);
    expect(del.body.changes).toEqual([{ kind: 'favorite', id: 'itunes:1', updatedAt: 200, deleted: true, data: null }]);
    expect(del.body.cursor).toBeGreaterThan(cursor);
  });

  it('validates changes', async () => {
    const { body } = await call('POST', '/v1/auth/login', { email: 'sync@example.com', password: 'password123' });
    const bad = await call('POST', '/v1/sync', { since: 0, changes: [{ kind: 'nope', id: 'x', updatedAt: 1 }] }, body.token);
    expect(bad.status).toBe(400);
    const missing = await call('POST', '/v1/sync', { since: 0, changes: [{ kind: 'playlist', id: 'x', updatedAt: 1, deleted: false }] }, body.token);
    expect(missing.body.error.code).toBe('invalid_change');
  });

  it('deleting an account revokes its tokens and data', async () => {
    const { body } = await call('POST', '/v1/auth/register', { email: 'bye@example.com', password: 'password123' });
    expect((await call('DELETE', '/v1/me', undefined, body.token)).status).toBe(200);
    expect((await call('GET', '/v1/me', undefined, body.token)).status).toBe(401);
    expect((await call('POST', '/v1/auth/login', { email: 'bye@example.com', password: 'password123' })).status).toBe(401);
  });
});

/* ---------------- Two devices (Windows + iPhone) via the shared core --------------- */

function memoryStorage(): KeyValueStorage {
  const m = new Map<string, string>();
  return {
    getItem: async (k) => m.get(k) ?? null,
    setItem: async (k, v) => void m.set(k, v),
    removeItem: async (k) => void m.delete(k),
  };
}

function device(): LyrixCore {
  return new LyrixCore({ storage: memoryStorage(), http: createFixtureHttpClient(0) });
}

const track = (n: number, title: string): Track => ({ id: `itunes:${n}`, source: 'itunes', title, artist: 'Fixture Artist' });

describe('end-to-end sync between two devices', () => {
  it('syncs favorites and playlists both ways, including deletions and guest data', async () => {
    const desktop = device();
    const phone = device();
    await Promise.all([desktop.init(), phone.init()]);

    // Desktop collects favorites as a guest, then creates an account: guest data merges up.
    desktop.toggleFavorite(track(1, 'Neon Harbor'));
    const roadTrip = desktop.createPlaylist('Road trip', [track(2, 'Paper Planets')]);
    await desktop.signUp({ email: 'devices@example.com', password: 'password123', displayName: 'Dev', serverUrl: base });
    await desktop.syncNow();
    expect(desktop.library.getState().dirty).toEqual({ favorites: [], playlists: [] });

    // Phone already has its own guest favorite; signing in merges both ways.
    phone.toggleFavorite(track(3, 'Slow Signal'));
    await phone.signIn({ email: 'devices@example.com', password: 'password123', serverUrl: base });
    await phone.syncNow();
    const phoneState = phone.library.getState();
    expect(phone.isFavorite('itunes:1')).toBe(true);
    expect(phone.isFavorite('itunes:3')).toBe(true);
    expect(phoneState.playlists[roadTrip.id]?.tracks.map((t) => t.title)).toEqual(['Paper Planets']);

    // Phone edits: add to playlist + unfavorite; desktop pulls them.
    phone.addToPlaylist(roadTrip.id, track(4, 'Glass Houses'));
    phone.toggleFavorite(track(1, 'Neon Harbor'));
    await phone.syncNow();
    await desktop.syncNow();
    expect(desktop.isFavorite('itunes:1')).toBe(false);
    expect(desktop.isFavorite('itunes:3')).toBe(true);
    expect(desktop.library.getState().playlists[roadTrip.id]?.tracks).toHaveLength(2);

    // Desktop deletes the playlist; phone sees the tombstone.
    desktop.deletePlaylist(roadTrip.id);
    await desktop.syncNow();
    await phone.syncNow();
    expect(phone.library.getState().playlists[roadTrip.id]?.deleted).toBe(true);
    expect(phone.getSyncStatus().state).toBe('idle');

    // Signing out keeps local data but stops syncing.
    await phone.signOut();
    expect(phone.session.getState()).toBeNull();
    expect(phone.isFavorite('itunes:3')).toBe(true);
    expect(phone.getSyncStatus().state).toBe('signed-out');

    desktop.dispose();
    phone.dispose();
  });

  it('surfaces offline errors without losing local edits', async () => {
    const core = device();
    await core.init();
    core.session.setState({ serverUrl: 'http://127.0.0.1:9', token: 'x', user: { id: 'u', email: 'e@x.io', displayName: 'E', createdAt: 0 } });
    core.toggleFavorite(track(9, 'Offline Song'));
    await core.syncNow();
    const status = core.getSyncStatus();
    expect(status.state).toBe('error');
    expect(status.state === 'error' && status.offline).toBe(true);
    expect(core.library.getState().dirty.favorites).toEqual(['itunes:9']);
    core.dispose();
  });

  it('signs out automatically when the token is rejected', async () => {
    const core = device();
    await core.init();
    core.session.setState({ serverUrl: base, token: 'expired.token.value', user: { id: 'u', email: 'e@x.io', displayName: 'E', createdAt: 0 } });
    await core.syncNow();
    expect(core.session.getState()).toBeNull();
    core.dispose();
  });
});
