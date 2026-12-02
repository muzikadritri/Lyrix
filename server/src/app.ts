import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { DUMMY_HASH, hashPassword, RateLimiter, signToken, verifyPassword, verifyToken } from './auth.js';
import { Database, type UserRow } from './db.js';

export const SERVER_NAME = 'lyrix-sync';
export const SERVER_VERSION = '1.0.0';

export interface AppOptions {
  /** SQLite file path, or ':memory:'. */
  dbFile: string;
  jwtSecret: string;
  tokenTtlSeconds?: number;
  corsOrigin?: string;
  /** Auth attempts per IP per window. */
  authRateLimit?: number;
  trustProxy?: boolean;
  log?: (line: string) => void;
}

const KINDS = new Set(['favorite', 'playlist']);
const MAX_BODY = 4 * 1024 * 1024;
const MAX_CHANGES = 2000;
const MAX_ENTITY_BYTES = 512 * 1024;
const PAGE = 5000;

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
}

function publicUser(u: UserRow): PublicUser {
  return { id: u.id, email: u.email, displayName: u.display_name, createdAt: u.created_at };
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const type = req.headers['content-type'] ?? '';
  if (!type.includes('application/json')) throw new HttpError(415, 'unsupported_media_type', 'Expected application/json');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'payload_too_large', 'Request body is too large');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body is not valid JSON');
  }
}

function str(v: unknown, field: string, { min = 0, max = 500 } = {}): string {
  if (typeof v !== 'string') throw new HttpError(400, 'invalid_input', `${field} is required`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new HttpError(400, 'invalid_input', `${field} must be ${min}–${max} characters`);
  return s;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function createLyrixServer(options: AppOptions): { server: Server; db: Database } {
  const db = new Database(options.dbFile);
  const ttl = options.tokenTtlSeconds ?? 60 * 60 * 24 * 60;
  const cors = options.corsOrigin ?? '*';
  const authLimiter = new RateLimiter(options.authRateLimit ?? 30, 5 * 60 * 1000);
  const log = options.log ?? (() => {});

  const issue = (u: UserRow) => ({ token: signToken({ sub: u.id, ver: u.token_version }, options.jwtSecret, ttl), user: publicUser(u) });

  function clientIp(req: IncomingMessage): string {
    if (options.trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim();
      if (first) return first;
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  function authenticate(req: IncomingMessage): UserRow {
    const header = req.headers.authorization ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) throw new HttpError(401, 'unauthorized', 'Sign in required');
    const claims = verifyToken(match[1]!, options.jwtSecret);
    if (!claims) throw new HttpError(401, 'invalid_token', 'Your session has expired. Please sign in again.');
    const user = db.userById(claims.sub);
    if (!user || user.token_version !== claims.ver) throw new HttpError(401, 'invalid_token', 'Your session has expired. Please sign in again.');
    return user;
  }

  function rateLimit(req: IncomingMessage) {
    const wait = authLimiter.check(clientIp(req));
    if (wait > 0) throw new HttpError(429, 'rate_limited', 'Too many attempts. Try again shortly.', { 'Retry-After': String(wait) });
  }

  type Handler = (req: IncomingMessage) => Promise<[number, unknown]>;
  const routes: Record<string, Handler> = {
    'GET /health': async () => [200, { ok: true, name: SERVER_NAME, version: SERVER_VERSION, time: Date.now() }],

    'POST /v1/auth/register': async (req) => {
      rateLimit(req);
      const body = (await readJson(req)) as Record<string, unknown> | null;
      const email = str(body?.email, 'Email', { min: 3, max: 254 }).toLowerCase();
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'invalid_email', 'Enter a valid email address');
      if (typeof body?.password !== 'string' || body.password.length < 8)
        throw new HttpError(400, 'weak_password', 'Use a password with at least 8 characters');
      if (body.password.length > 200) throw new HttpError(400, 'invalid_input', 'That password is too long');
      const displayName =
        typeof body.displayName === 'string' && body.displayName.trim()
          ? str(body.displayName, 'Display name', { min: 1, max: 60 })
          : email.split('@')[0]!.slice(0, 60);
      if (db.userByEmail(email)) throw new HttpError(409, 'email_taken', 'An account with this email already exists');
      const row = {
        id: randomUUID(),
        email,
        display_name: displayName,
        password_hash: await hashPassword(body.password),
        created_at: Date.now(),
      };
      try {
        db.insertUser(row);
      } catch {
        throw new HttpError(409, 'email_taken', 'An account with this email already exists');
      }
      return [201, issue({ ...row, token_version: 0 })];
    },

    'POST /v1/auth/login': async (req) => {
      rateLimit(req);
      const body = (await readJson(req)) as Record<string, unknown> | null;
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      const user = email ? db.userByEmail(email) : undefined;
      const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
      if (!user || !ok) throw new HttpError(401, 'invalid_credentials', 'Incorrect email or password');
      return [200, issue(user)];
    },

    'GET /v1/me': async (req) => {
      const user = authenticate(req);
      return [200, { user: publicUser(user), stats: { items: db.entityCount(user.id) } }];
    },

    'PATCH /v1/me': async (req) => {
      const user = authenticate(req);
      const body = (await readJson(req)) as Record<string, unknown> | null;
      const displayName = str(body?.displayName, 'Display name', { min: 1, max: 60 });
      db.updateDisplayName(user.id, displayName);
      return [200, { user: publicUser({ ...user, display_name: displayName }) }];
    },

    'DELETE /v1/me': async (req) => {
      const user = authenticate(req);
      db.deleteUser(user.id);
      return [200, { ok: true }];
    },

    'POST /v1/sync': async (req) => {
      const user = authenticate(req);
      const body = (await readJson(req)) as { since?: unknown; changes?: unknown } | null;
      const since = typeof body?.since === 'number' && Number.isFinite(body.since) && body.since >= 0 ? Math.floor(body.since) : 0;
      const changes = Array.isArray(body?.changes) ? body!.changes : [];
      if (changes.length > MAX_CHANGES) throw new HttpError(413, 'too_many_changes', `Send at most ${MAX_CHANGES} changes per request`);

      const valid = changes.map((c: unknown, i: number) => {
        const ch = c as Record<string, unknown>;
        if (!ch || typeof ch !== 'object') throw new HttpError(400, 'invalid_change', `Change ${i} is not an object`);
        if (typeof ch.kind !== 'string' || !KINDS.has(ch.kind)) throw new HttpError(400, 'invalid_change', `Change ${i} has an unknown kind`);
        if (typeof ch.id !== 'string' || !ch.id || ch.id.length > 256) throw new HttpError(400, 'invalid_change', `Change ${i} has an invalid id`);
        if (typeof ch.updatedAt !== 'number' || !Number.isFinite(ch.updatedAt)) throw new HttpError(400, 'invalid_change', `Change ${i} needs updatedAt`);
        const deleted = Boolean(ch.deleted);
        let data: string | null = null;
        if (!deleted) {
          if (!ch.data || typeof ch.data !== 'object') throw new HttpError(400, 'invalid_change', `Change ${i} is missing data`);
          data = JSON.stringify(ch.data);
          if (data.length > MAX_ENTITY_BYTES) throw new HttpError(413, 'entity_too_large', `Change ${i} is too large`);
        }
        return { kind: ch.kind, id: ch.id, updatedAt: Math.floor(ch.updatedAt), deleted, data };
      });

      let applied = 0;
      db.transaction(() => {
        for (const c of valid) if (db.upsertIfNewer(user.id, c.kind, c.id, c.updatedAt, c.deleted, c.data)) applied++;
      });

      const rows = db.changesSince(user.id, since, PAGE + 1);
      const hasMore = rows.length > PAGE;
      const page = hasMore ? rows.slice(0, PAGE) : rows;
      const cursor = page.length ? page[page.length - 1]!.seq : since;
      log(`sync user=${user.id.slice(0, 8)} pushed=${valid.length} applied=${applied} pulled=${page.length}`);
      return [
        200,
        {
          cursor,
          hasMore,
          serverTime: Date.now(),
          changes: page.map((r) => ({
            kind: r.kind,
            id: r.id,
            updatedAt: r.updated_at,
            deleted: r.deleted === 1,
            data: r.deleted === 1 || r.data === null ? null : JSON.parse(r.data),
          })),
        },
      ];
    },
  };

  function send(res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) {
    const json = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Access-Control-Allow-Origin': cors,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Max-Age': '600',
      ...extra,
    });
    res.end(json);
  }

  const server = createServer(async (req, res) => {
    const started = Date.now();
    const path = (req.url ?? '/').split('?')[0]!.replace(/\/+$/, '') || '/';
    const method = req.method ?? 'GET';
    let status = 500;
    try {
      if (method === 'OPTIONS') {
        status = 204;
        send(res, 204, undefined);
        return;
      }
      const handler = routes[`${method} ${path}`];
      if (!handler) {
        const known = Object.keys(routes).some((k) => k.endsWith(` ${path}`));
        throw new HttpError(known ? 405 : 404, known ? 'method_not_allowed' : 'not_found', known ? 'Method not allowed' : 'Not found');
      }
      const [code, body] = await handler(req);
      status = code;
      send(res, code, body);
    } catch (err) {
      if (err instanceof HttpError) {
        status = err.status;
        send(res, err.status, { error: { code: err.code, message: err.message } }, err.headers);
      } else {
        status = 500;
        log(`error ${method} ${path}: ${err instanceof Error ? err.stack : String(err)}`);
        send(res, 500, { error: { code: 'internal', message: 'Something went wrong on the server' } });
      }
    } finally {
      if (path !== '/health') log(`${method} ${path} ${status} ${Date.now() - started}ms`);
    }
  });

  server.on('close', () => db.close());
  return { server, db };
}
