//! Key/value persistence: one JSON file per key in `<app data>/storage`.
//! Writes are atomic (temp file + rename) and serialised, so a crash or two
//! overlapping saves can never leave a truncated library behind.

use std::path::{Path, PathBuf};

use serde_json::Value;
use tauri::State;
use tokio::sync::Mutex;

pub struct Storage {
    pub dir: PathBuf,
    write_lock: Mutex<()>,
}

impl Storage {
    pub fn new(data_dir: &Path) -> std::io::Result<Self> {
        let dir = data_dir.join("storage");
        std::fs::create_dir_all(&dir)?;
        Ok(Self { dir, write_lock: Mutex::new(()) })
    }

    fn file(&self, key: &str) -> Result<PathBuf, String> {
        let valid = !key.is_empty()
            && key.len() <= 120
            && key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'));
        if !valid {
            return Err(format!("invalid storage key: {key}"));
        }
        Ok(self.dir.join(format!("{key}.json")))
    }

    pub fn read(&self, key: &str) -> Result<Option<String>, String> {
        let path = self.file(key)?;
        match std::fs::read_to_string(&path) {
            Ok(text) => Ok(Some(text)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Parse a stored JSON document (used by the backend at startup).
    pub fn read_json(&self, key: &str) -> Option<Value> {
        self.read(key).ok().flatten().and_then(|t| serde_json::from_str(&t).ok())
    }

    pub async fn write(&self, key: &str, value: &str) -> Result<(), String> {
        let path = self.file(key)?;
        let _guard = self.write_lock.lock().await;
        let tmp = path.with_extension(format!("json.{}.tmp", std::process::id()));
        std::fs::write(&tmp, value).map_err(|e| e.to_string())?;
        // std::fs::rename replaces the destination atomically on Windows too.
        std::fs::rename(&tmp, &path).map_err(|e| {
            let _ = std::fs::remove_file(&tmp);
            e.to_string()
        })
    }

    pub async fn remove(&self, key: &str) -> Result<(), String> {
        let path = self.file(key)?;
        let _guard = self.write_lock.lock().await;
        match std::fs::remove_file(path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

#[tauri::command]
pub fn storage_get(storage: State<'_, Storage>, key: String) -> Result<Option<String>, String> {
    storage.read(&key)
}

#[tauri::command]
pub async fn storage_set(storage: State<'_, Storage>, key: String, value: String) -> Result<(), String> {
    storage.write(&key, &value).await
}

#[tauri::command]
pub async fn storage_remove(storage: State<'_, Storage>, key: String) -> Result<(), String> {
    storage.remove(&key).await
}
