import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface UserRow {
  id: string;
  email: string;
  display_name: string;
  password_hash: string;
  created_at: number;
  token_version: number;
}

export interface EntityRow {
  kind: string;
  id: string;
  data: string | null;
  updated_at: number;
  deleted: number;
  seq: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS entities (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  id         TEXT NOT NULL,
  data       TEXT,
  updated_at INTEGER NOT NULL,
  deleted    INTEGER NOT NULL DEFAULT 0,
  seq        INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX IF NOT EXISTS entities_user_seq ON entities(user_id, seq);
CREATE TABLE IF NOT EXISTS counters (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT OR IGNORE INTO counters(name, value) VALUES ('seq', 0);
`;

export class Database {
  private db: DatabaseSync;

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /* --------------------------------- Users -------------------------------- */

  insertUser(user: Omit<UserRow, 'token_version'>): void {
    this.db
      .prepare('INSERT INTO users (id, email, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(user.id, user.email, user.display_name, user.password_hash, user.created_at);
  }

  userByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  }

  userById(id: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  updateDisplayName(id: string, displayName: string): void {
    this.db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, id);
  }

  deleteUser(id: string): void {
    this.transaction(() => {
      this.db.prepare('DELETE FROM entities WHERE user_id = ?').run(id);
      this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
  }

  countUsers(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n;
  }

  /* ------------------------------- Entities ------------------------------- */

  private nextSeq(): number {
    const row = this.db.prepare("UPDATE counters SET value = value + 1 WHERE name = 'seq' RETURNING value").get() as {
      value: number;
    };
    return row.value;
  }

  entityVersion(userId: string, kind: string, id: string): number | undefined {
    const row = this.db
      .prepare('SELECT updated_at FROM entities WHERE user_id = ? AND kind = ? AND id = ?')
      .get(userId, kind, id) as { updated_at: number } | undefined;
    return row?.updated_at;
  }

  /** Write an entity if it is newer than what we have (last-write-wins). */
  upsertIfNewer(userId: string, kind: string, id: string, updatedAt: number, deleted: boolean, data: string | null): boolean {
    const current = this.entityVersion(userId, kind, id);
    if (current !== undefined && current >= updatedAt) return false;
    const seq = this.nextSeq();
    this.db
      .prepare(
        `INSERT INTO entities (user_id, kind, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at,
           deleted = excluded.deleted, seq = excluded.seq`,
      )
      .run(userId, kind, id, deleted ? null : data, updatedAt, deleted ? 1 : 0, seq);
    return true;
  }

  changesSince(userId: string, since: number, limit: number): EntityRow[] {
    return this.db
      .prepare('SELECT kind, id, data, updated_at, deleted, seq FROM entities WHERE user_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
      .all(userId, since, limit) as unknown as EntityRow[];
  }

  entityCount(userId: string): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM entities WHERE user_id = ? AND deleted = 0').get(userId) as { n: number }).n;
  }
}
