//! Local audio files: read tags (title, artist, album, duration, cover art,
//! embedded lyrics) with `lofty`, and allow the file on the asset protocol so
//! the renderer can stream it with `convertFileSrc(path)`.

use std::path::{Path, PathBuf};

use base64::Engine;
use lofty::prelude::*;
use serde::Serialize;
use tauri::{AppHandle, Manager};

pub const AUDIO_EXTENSIONS: &[&str] = &["mp3", "m4a", "aac", "flac", "wav", "ogg", "oga", "opus", "webm"];
const MAX_COVER_BYTES: usize = 4 * 1024 * 1024;

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LocalAudio {
    path: String,
    file_name: String,
    title: String,
    artist: String,
    album: Option<String>,
    duration_ms: Option<u64>,
    picture_data_url: Option<String>,
    synced_lrc: Option<String>,
    plain_lyrics: Option<String>,
}

pub fn is_audio_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| AUDIO_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
}

/// "03 - Artist - Title.mp3" → (Some("Artist"), "Title")
fn guess_from_filename(name: &str) -> (Option<String>, String) {
    let stem = name.rsplit_once('.').map(|(s, _)| s).unwrap_or(name).replace('_', " ");
    let stem = stem.trim_start_matches(|c: char| c.is_ascii_digit()).trim_start_matches([' ', '.', '-', '_']).trim();
    match stem.split_once(" - ") {
        Some((artist, title)) => (Some(artist.trim().to_string()), title.trim().to_string()),
        None => (None, stem.to_string()),
    }
}

fn looks_like_lrc(text: &str) -> bool {
    text.lines().take(12).any(|l| {
        let l = l.trim_start();
        l.len() > 6 && l.starts_with('[') && l.as_bytes().get(1).is_some_and(u8::is_ascii_digit) && l.contains(':')
    })
}

pub fn read_tags(path: &Path) -> Result<LocalAudio, String> {
    if !is_audio_path(path) {
        return Err("Not a supported audio file".into());
    }
    let meta = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("Not a file".into());
    }
    let file_name = path.file_name().and_then(|n| n.to_str()).unwrap_or("Audio").to_string();
    let (guess_artist, guess_title) = guess_from_filename(&file_name);
    let mut out = LocalAudio {
        path: path.to_string_lossy().into_owned(),
        file_name,
        title: guess_title,
        artist: guess_artist.unwrap_or_else(|| "Unknown artist".into()),
        ..Default::default()
    };

    // Untagged or unusual containers fall back to the filename guess.
    if let Ok(tagged) = lofty::read_from_path(path) {
        let duration = tagged.properties().duration();
        if !duration.is_zero() {
            out.duration_ms = Some(duration.as_millis() as u64);
        }
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            if let Some(t) = tag.title().filter(|t| !t.trim().is_empty()) {
                out.title = t.trim().to_string();
            }
            if let Some(a) = tag.artist().filter(|a| !a.trim().is_empty()) {
                out.artist = a.trim().to_string();
            }
            out.album = tag.album().map(|a| a.trim().to_string()).filter(|a| !a.is_empty());
            if let Some(pic) = tag.pictures().first() {
                if pic.data().len() <= MAX_COVER_BYTES {
                    let mime = pic.mime_type().map(|m| m.as_str().to_string()).unwrap_or_else(|| "image/jpeg".into());
                    let b64 = base64::engine::general_purpose::STANDARD.encode(pic.data());
                    out.picture_data_url = Some(format!("data:{mime};base64,{b64}"));
                }
            }
            let lyrics = tag
                .get_string(ItemKey::Lyrics)
                .or_else(|| tag.get_string(ItemKey::UnsyncLyrics))
                .map(str::trim)
                .filter(|l| !l.is_empty());
            if let Some(text) = lyrics {
                if looks_like_lrc(text) {
                    out.synced_lrc = Some(text.to_string());
                } else {
                    out.plain_lyrics = Some(text.to_string());
                }
            }
        }
    }
    Ok(out)
}

/// Read tags and grant the asset protocol access to exactly this file.
#[tauri::command]
pub async fn read_audio_file(app: AppHandle, path: String) -> Result<LocalAudio, String> {
    let path = PathBuf::from(path);
    let audio = tauri::async_runtime::spawn_blocking({
        let path = path.clone();
        move || read_tags(&path)
    })
    .await
    .map_err(|e| e.to_string())??;
    app.asset_protocol_scope().allow_file(&path).map_err(|e| e.to_string())?;
    Ok(audio)
}

/// Files passed on the command line ("Open with Lyrix", drag onto the exe).
pub fn audio_args<I: IntoIterator<Item = String>>(args: I) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with('-') && is_audio_path(Path::new(a)) && Path::new(a).is_file())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn filename_guess() {
        assert_eq!(guess_from_filename("03 - Radio Ghosts - Slow Signal.mp3"), (Some("Radio Ghosts".into()), "Slow Signal".into()));
        assert_eq!(guess_from_filename("Neon_Harbor.flac"), (None, "Neon Harbor".into()));
    }

    #[test]
    fn lrc_detection() {
        assert!(looks_like_lrc("[00:12.40]Streetlights hum\n[00:16.10]Painting puddles"));
        assert!(!looks_like_lrc("Streetlights hum\nPainting puddles [chorus]"));
    }

    #[test]
    fn audio_extensions() {
        assert!(is_audio_path(Path::new("C:/Music/a.MP3")));
        assert!(!is_audio_path(Path::new("C:/Music/a.txt")));
    }
}
