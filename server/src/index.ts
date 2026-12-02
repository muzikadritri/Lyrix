import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createLyrixServer, SERVER_NAME, SERVER_VERSION } from './app.js';

const dataDir = resolve(process.env.LYRIX_DATA_DIR ?? './data');
mkdirSync(dataDir, { recursive: true });

function loadSecret(): string {
  if (process.env.LYRIX_JWT_SECRET && process.env.LYRIX_JWT_SECRET.length >= 32) return process.env.LYRIX_JWT_SECRET;
  if (process.env.LYRIX_JWT_SECRET) console.warn('LYRIX_JWT_SECRET is shorter than 32 characters; generating one instead.');
  const file = join(dataDir, 'jwt-secret');
  if (existsSync(file)) return readFileSync(file, 'utf8').trim();
  const secret = randomBytes(48).toString('base64url');
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';

const { server, db } = createLyrixServer({
  dbFile: join(dataDir, 'lyrix.db'),
  jwtSecret: loadSecret(),
  corsOrigin: process.env.LYRIX_CORS_ORIGIN ?? '*',
  trustProxy: process.env.LYRIX_TRUST_PROXY === '1',
  log: (line) => console.log(`${new Date().toISOString()} ${line}`),
});

server.listen(port, host, () => {
  console.log(`${SERVER_NAME} ${SERVER_VERSION} listening on http://${host}:${port} (data: ${dataDir}, users: ${db.countUsers()})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
