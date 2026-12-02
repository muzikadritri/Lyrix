//! SQLite storage: users and synced entities (favorites, playlists).

use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;

const SCHEMA: &str = r#"
PRAGMA foreign_keys = ON;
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
"#;

#[derive(Debug, Clone)]
pub struct UserRow {
    pub id: String,
    pub email: String,
    pub display_name: String,
    pub password_hash: String,
    pub created_at: i64,
    pub token_version: i64,
}

#[derive(Debug, Clone)]
pub struct EntityRow {
    pub kind: String,
    pub id: String,
    pub data: Option<String>,
    pub updated_at: i64,
    pub deleted: bool,
    pub seq: i64,
}

pub struct IncomingChange {
    pub kind: String,
    pub id: String,
    pub updated_at: i64,
    pub deleted: bool,
    pub data: Option<String>,
}

pub struct Db {
    conn: Connection,
}

fn user_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<UserRow> {
    Ok(UserRow {
        id: row.get("id")?,
        email: row.get("email")?,
        display_name: row.get("display_name")?,
        password_hash: row.get("password_hash")?,
        created_at: row.get("created_at")?,
        token_version: row.get("token_version")?,
    })
}

impl Db {
    pub fn open(path: &Path) -> rusqlite::Result<Self> {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.execute_batch(SCHEMA)?;
        Ok(Self { conn })
    }

    pub fn open_in_memory() -> rusqlite::Result<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch(SCHEMA)?;
        Ok(Self { conn })
    }

    pub fn insert_user(&self, u: &UserRow) -> rusqlite::Result<()> {
        self.conn.execute(
            "INSERT INTO users (id, email, display_name, password_hash, created_at, token_version) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![u.id, u.email, u.display_name, u.password_hash, u.created_at, u.token_version],
        )?;
        Ok(())
    }

    pub fn user_by_email(&self, email: &str) -> rusqlite::Result<Option<UserRow>> {
        self.conn.query_row("SELECT * FROM users WHERE email = ?1", [email], user_from_row).optional()
    }

    pub fn user_by_id(&self, id: &str) -> rusqlite::Result<Option<UserRow>> {
        self.conn.query_row("SELECT * FROM users WHERE id = ?1", [id], user_from_row).optional()
    }

    pub fn update_display_name(&self, id: &str, name: &str) -> rusqlite::Result<()> {
        self.conn.execute("UPDATE users SET display_name = ?1 WHERE id = ?2", params![name, id])?;
        Ok(())
    }

    pub fn delete_user(&mut self, id: &str) -> rusqlite::Result<()> {
        let tx = self.conn.transaction()?;
        tx.execute("DELETE FROM entities WHERE user_id = ?1", [id])?;
        tx.execute("DELETE FROM users WHERE id = ?1", [id])?;
        tx.commit()
    }

    pub fn count_users(&self) -> rusqlite::Result<i64> {
        self.conn.query_row("SELECT COUNT(*) FROM users", [], |r| r.get(0))
    }

    pub fn entity_count(&self, user_id: &str) -> rusqlite::Result<i64> {
        self.conn
            .query_row("SELECT COUNT(*) FROM entities WHERE user_id = ?1 AND deleted = 0", [user_id], |r| r.get(0))
    }

    /// Apply changes with last-write-wins in one transaction. Returns how many were accepted.
    pub fn apply_changes(&mut self, user_id: &str, changes: &[IncomingChange]) -> rusqlite::Result<usize> {
        let tx = self.conn.transaction()?;
        let mut applied = 0;
        for c in changes {
            let current: Option<i64> = tx
                .query_row(
                    "SELECT updated_at FROM entities WHERE user_id = ?1 AND kind = ?2 AND id = ?3",
                    params![user_id, c.kind, c.id],
                    |r| r.get(0),
                )
                .optional()?;
            if matches!(current, Some(v) if v >= c.updated_at) {
                continue;
            }
            let seq: i64 =
                tx.query_row("UPDATE counters SET value = value + 1 WHERE name = 'seq' RETURNING value", [], |r| r.get(0))?;
            tx.execute(
                "INSERT INTO entities (user_id, kind, id, data, updated_at, deleted, seq) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at,
                   deleted = excluded.deleted, seq = excluded.seq",
                params![
                    user_id,
                    c.kind,
                    c.id,
                    if c.deleted { None } else { c.data.clone() },
                    c.updated_at,
                    c.deleted as i64,
                    seq
                ],
            )?;
            applied += 1;
        }
        tx.commit()?;
        Ok(applied)
    }

    pub fn changes_since(&self, user_id: &str, since: i64, limit: i64) -> rusqlite::Result<Vec<EntityRow>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT kind, id, data, updated_at, deleted, seq FROM entities WHERE user_id = ?1 AND seq > ?2 ORDER BY seq ASC LIMIT ?3",
        )?;
        let rows = stmt.query_map(params![user_id, since, limit], |r| {
            Ok(EntityRow {
                kind: r.get(0)?,
                id: r.get(1)?,
                data: r.get(2)?,
                updated_at: r.get(3)?,
                deleted: r.get::<_, i64>(4)? == 1,
                seq: r.get(5)?,
            })
        })?;
        rows.collect()
    }
}
