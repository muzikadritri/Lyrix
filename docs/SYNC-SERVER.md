# Lyrix sync: accounts, favorites & playlists

Lyrix works fully offline without an account. Your favorites, playlists and
history are stored on the device. To sync between Windows and iPhone you sign in
to a **Lyrix sync server**: a small Rust program (`crates/lyrix-sync`, axum +
SQLite, about 5 MB) that you run yourself. **It costs nothing.**

## Option 1: Host sync on your PC (recommended, zero setup)

The Windows app has the sync server built in.

1. **Lyrix for Windows → Settings → Account & sync → turn on "Host sync on this PC".**
   Windows Firewall asks once whether to allow Lyrix on private networks: allow it.
   The desktop app signs itself in to `http://127.0.0.1:8787`.
2. Settings shows your PC's address, e.g. `http://192.168.1.20:8787`.
3. **Lyrix for iPhone → Settings → Account → Sync server**: enter that address,
   then create an account (or sign in with the same email and password you used on
   Windows). Allow "Local Network" access when iOS asks.

Your iPhone syncs whenever it's on the same Wi-Fi as the PC and Lyrix is running
there. Away from home, edits are queued on the phone and sync automatically when
you're back.

**Sync from anywhere, still free:** install [Tailscale](https://tailscale.com)
(free for personal use) on the PC and the iPhone. Then use the PC's Tailscale
address (`http://100.x.y.z:8787`) instead.

## Option 2: Run the server on any always-on machine

A Raspberry Pi, a NAS, an old laptop or a home server all work.

### Prebuilt binary (from source)

```bash
cargo build -p lyrix-sync --release        # → target/release/lyrix-sync(.exe)
LYRIX_DATA_DIR=./data ./target/release/lyrix-sync
```

### Docker

```bash
docker build -f crates/lyrix-sync/Dockerfile -t lyrix-sync .
docker run -d --name lyrix-sync -p 8787:8787 -v lyrix-data:/data --restart unless-stopped lyrix-sync
curl http://localhost:8787/health
```

On startup the server prints every address it can be reached at on your network.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `LYRIX_DATA_DIR` | `./data` | SQLite database + generated secret |
| `LYRIX_JWT_SECRET` | generated | Token signing key (≥ 32 chars). Generated and stored in the data dir when unset |
| `LYRIX_CORS_ORIGIN` | `*` | CORS allow-origin header |
| `LYRIX_TRUST_PROXY` | `0` | Set to `1` behind a reverse proxy so rate limits use `X-Forwarded-For` |
| `LYRIX_AUTH_RATE_LIMIT` | `30` | Sign-in/sign-up attempts per IP per 5 minutes |

If you expose the server to the internet, put it behind HTTPS (for example
Caddy's automatic certificates). iOS only allows plain `http://` for local network
addresses.

To pre-fill the server address in the apps at build time:

- Windows: `LYRIX_SYNC_URL=http://192.168.1.20:8787 npm run desktop:dist`
- iPhone: `EXPO_PUBLIC_LYRIX_SYNC_URL=...` when building

## API

All bodies are JSON. Authenticated routes need `Authorization: Bearer <token>`.
Errors look like `{ "error": { "code": "invalid_credentials", "message": "…" } }`.

| Method | Path | Body | Response |
| --- | --- | --- | --- |
| `GET` | `/health` | — | `{ ok, name, version, time }` |
| `POST` | `/v1/auth/register` | `{ email, password, displayName? }` | `201 { token, user }` |
| `POST` | `/v1/auth/login` | `{ email, password }` | `{ token, user }` |
| `GET` | `/v1/me` | — | `{ user, stats }` |
| `PATCH` | `/v1/me` | `{ displayName }` | `{ user }` |
| `DELETE` | `/v1/me` | — | `{ ok: true }`: deletes the account and all synced data |
| `POST` | `/v1/sync` | `{ since, changes[] }` | `{ cursor, hasMore, serverTime, changes[] }` |

### Sync protocol

Favorites and playlists are **entities** with an `id`, a client `updatedAt`
timestamp and a `deleted` tombstone flag.

1. The client sends every locally edited entity (`changes`) plus the last
   server `cursor` it saw (`since`).
2. The server keeps an entity only if its `updatedAt` is newer than the stored
   one (**last-write-wins**). Each accepted write gets a new global sequence number.
3. The server returns all of the user's entities with a sequence number greater
   than `since`, along with the new `cursor`. The client merges them with the same rule.
   `hasMore` means it should call again.

Deletions are tombstones, so they propagate like any other edit. A guest
library that signs in is marked entirely dirty and merged into the account.
Clients queue edits while offline and push them on the next sync, which runs
after edits (debounced), every 90 s, and on demand.

### Security

- Passwords are hashed with scrypt (N=16384, r=8, p=1, 16-byte salt) and compared in constant time.
- Tokens are HS256 JWTs (60-day expiry) bound to a per-user `token_version`.
  Deleting the account invalidates every token immediately.
- Auth endpoints are rate limited per IP.
- Request bodies are capped at 4 MB, with at most 2,000 changes and 512 KB per entity.

### Tests

```bash
npm test -w @lyrix/sync-server   # cargo unit tests + TypeScript end-to-end tests against the real binary
```

The end-to-end suite (`crates/lyrix-sync/e2e/server.test.ts`) runs two
`LyrixCore` instances, a "desktop" and a "phone", against the server. It covers
guest merge, two-way edits, deletions, sign-out, offline queueing and expired tokens.
