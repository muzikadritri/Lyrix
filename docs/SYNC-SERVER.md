# Lyrix sync server

The account system and favorites/playlist sync are served by `server/`, a
small Node.js service with **zero runtime dependencies** (Node ≥ 22.13, built-in
`node:sqlite`). Both apps work fully offline as guests. Signing in to a sync
server merges the guest library into the account and keeps every device in step.

## Run it

### Docker (recommended)

```bash
# from the repository root
docker build -f server/Dockerfile -t lyrix-sync .
docker run -d --name lyrix-sync -p 8787:8787 -v lyrix-data:/data lyrix-sync
curl http://localhost:8787/health
```

### Node

```bash
npm install
npm run build -w @lyrix/server
PORT=8787 LYRIX_DATA_DIR=./data npm run start -w @lyrix/server
```

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8787` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `LYRIX_DATA_DIR` | `./data` | SQLite database + generated secret |
| `LYRIX_JWT_SECRET` | generated | Token signing key (≥ 32 chars). Generated and stored in the data dir when unset |
| `LYRIX_CORS_ORIGIN` | `*` | CORS allow-origin header |
| `LYRIX_TRUST_PROXY` | `0` | Set to `1` behind a reverse proxy so rate limits use `X-Forwarded-For` |

### Deploying publicly

Any container host works (Fly.io, Railway, Render, a VPS). Requirements:

1. **HTTPS.** iOS App Transport Security blocks plain-HTTP servers, so put the
   server behind TLS (the host's managed TLS, Caddy, nginx…).
2. **A persistent volume** mounted at `/data`.
3. Optionally a fixed `LYRIX_JWT_SECRET` so tokens survive a volume reset.

Then enter the URL (e.g. `https://sync.example.com`) in either app under
**Account → Sync server**. To pre-fill it for everyone, set it at build time:

- Windows: `LYRIX_SYNC_URL=https://sync.example.com npm run desktop:dist`
- iPhone: `EXPO_PUBLIC_LYRIX_SYNC_URL=https://sync.example.com` in the EAS build
  environment (`eas.json` → `build.production.env`).

For local development the desktop app can talk to `http://localhost:8787`
directly, and the iOS Simulator can reach the Mac's localhost the same way.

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
   one (**last-write-wins**). Each accepted write gets a new global sequence
   number.
3. The server returns all of the user's entities with a sequence number greater
   than `since`, along with the new `cursor`. The client merges them with the
   same rule. `hasMore` means it should call again.

Deletions are tombstones, so they propagate like any other edit. A guest
library that signs in is marked entirely dirty and merged into the account.
Clients queue edits while offline and push them on the next sync, which runs
after edits (debounced), every 90 s, and on demand.

### Security

- Passwords are hashed with scrypt (N=16384, r=8, p=1, 16-byte salt) and compared in constant time.
- Tokens are HS256 JWTs (60-day expiry) bound to a per-user `token_version`.
  Deleting the account invalidates every token immediately.
- Auth endpoints are rate limited per IP (30 attempts / 5 min).
- Request bodies are capped at 4 MB, with at most 2,000 changes and 512 KB per entity.
