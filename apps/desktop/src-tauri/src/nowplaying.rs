//! "Now playing" from other apps (Spotify, YouTube Music in a browser, …).
//!
//! On Windows every player that shows up in the volume/media flyout reports
//! to the System Media Transport Controls (SMTC). Lyrix only reads the title,
//! artist, album art and timeline from there. It needs no Spotify API access
//! and works with free Spotify accounts. The renderer polls `now_playing`
//! and shows synced lyrics for whatever is playing.

use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Manager};

/// Mirrors `NowPlaying` in packages/shared/src/nowplaying.ts.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub app: String,
    pub app_id: String,
    pub title: String,
    pub artist: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub album: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<u64>,
    pub position_ms: u64,
    /// Epoch ms when `position_ms` was measured.
    pub sampled_at: u64,
    pub playing: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artwork_url: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Control {
    PlayPause,
    Next,
    Previous,
}

impl Control {
    fn parse(s: &str) -> Option<Self> {
        match s {
            "play_pause" => Some(Self::PlayPause),
            "next" => Some(Self::Next),
            "previous" => Some(Self::Previous),
            _ => None,
        }
    }
}

pub fn epoch_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Windows FILETIME-style ticks (100 ns since 1601-01-01 UTC) → epoch ms.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn filetime_to_epoch_ms(ticks: i64) -> Option<u64> {
    const EPOCH_DIFF: i64 = 116_444_736_000_000_000;
    (ticks > EPOCH_DIFF).then(|| ((ticks - EPOCH_DIFF) / 10_000) as u64)
}

/// A friendly name for an SMTC source app id (AppUserModelId or exe name).
#[cfg_attr(not(windows), allow(dead_code))]
pub fn app_display_name(app_id: &str) -> String {
    let id = app_id.to_ascii_lowercase();
    const KNOWN: &[(&str, &str)] = &[
        ("spotify", "Spotify"),
        ("cinhimbnkkaeohfgghhklpknlkffjgod", "YouTube Music"),
        ("youtube music", "YouTube Music"),
        ("msedge", "Microsoft Edge"),
        ("chrome", "Google Chrome"),
        ("firefox", "Firefox"),
        ("308046b0af4a39cb", "Firefox"),
        ("brave", "Brave"),
        ("opera", "Opera"),
        ("vivaldi", "Vivaldi"),
        ("zunemusic", "Media Player"),
        ("applemusic", "Apple Music"),
        ("itunes", "iTunes"),
        ("tidal", "TIDAL"),
        ("deezer", "Deezer"),
        ("amazon", "Amazon Music"),
        ("foobar2000", "foobar2000"),
        ("vlc", "VLC"),
    ];
    if let Some((_, name)) = KNOWN.iter().find(|(k, _)| id.contains(k)) {
        return (*name).to_string();
    }
    // "Publisher.App_hash!App" → "App"; "player.exe" → "Player".
    let tail = app_id.rsplit('!').next().unwrap_or(app_id);
    let tail = tail.rsplit(['\\', '/']).next().unwrap_or(tail);
    let tail = tail.strip_suffix(".exe").or_else(|| tail.strip_suffix(".EXE")).unwrap_or(tail);
    let mut chars = tail.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().chain(chars).collect(),
        None => "Another app".to_string(),
    }
}

/// True for Lyrix's own media session (its WebView2 also reports to SMTC).
#[cfg_attr(not(windows), allow(dead_code))]
pub fn is_own_session(app_id: &str, own_exe: &str) -> bool {
    let id = app_id.to_ascii_lowercase();
    id.contains("lyrix") || id.contains("msedgewebview2") || (!own_exe.is_empty() && id == own_exe.to_ascii_lowercase())
}

/// Which session to follow: a playing one first, then Spotify, then the
/// session Windows itself considers current.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn session_score(app_id: &str, playing: bool, is_current: bool) -> i32 {
    let mut score = 0;
    if playing {
        score += 100;
    }
    if app_id.to_ascii_lowercase().contains("spotify") {
        score += 20;
    }
    if is_current {
        score += 10;
    }
    score
}

/* ------------------------------ Fixture mode ------------------------------ */

/// A simulated Spotify session for demos, screenshots and CI: two fictional
/// songs from the fixture catalogue that advance in real time.
const FIXTURE_SONGS: &[(&str, &str, &str, u64)] = &[
    ("Neon Harbor", "The Midnight Static", "Lights Over Water", 214_000),
    ("Paper Planets", "Juniper Vale", "Kitchen Wall Astronomy", 186_000),
];

#[derive(Debug)]
pub struct FixtureSession {
    index: usize,
    /// Position at `anchor_at`.
    anchor_pos: u64,
    anchor_at: u64,
    playing: bool,
}

impl FixtureSession {
    pub fn new(now: u64) -> Self {
        Self { index: 0, anchor_pos: 38_000, anchor_at: now, playing: true }
    }

    fn duration(&self) -> u64 {
        FIXTURE_SONGS[self.index].3
    }

    fn position(&self, now: u64) -> u64 {
        if self.playing {
            self.anchor_pos + now.saturating_sub(self.anchor_at)
        } else {
            self.anchor_pos
        }
    }

    /// Moves on to the next song when the current one has ended.
    fn advance(&mut self, now: u64) {
        while self.position(now) >= self.duration() {
            let overflow = self.position(now) - self.duration();
            self.index = (self.index + 1) % FIXTURE_SONGS.len();
            self.anchor_pos = overflow.min(self.duration().saturating_sub(1));
            self.anchor_at = now;
        }
    }

    pub fn read(&mut self, now: u64) -> NowPlaying {
        self.advance(now);
        let (title, artist, album, duration) = FIXTURE_SONGS[self.index];
        NowPlaying {
            app: "Spotify".into(),
            app_id: "Spotify.exe".into(),
            title: title.into(),
            artist: artist.into(),
            album: Some(album.into()),
            duration_ms: Some(duration),
            position_ms: self.position(now),
            sampled_at: now,
            playing: self.playing,
            artwork_url: None,
        }
    }

    pub fn control(&mut self, action: Control, now: u64) {
        self.advance(now);
        match action {
            Control::PlayPause => {
                self.anchor_pos = self.position(now);
                self.anchor_at = now;
                self.playing = !self.playing;
            }
            Control::Next | Control::Previous => {
                let n = FIXTURE_SONGS.len();
                self.index = if action == Control::Next { (self.index + 1) % n } else { (self.index + n - 1) % n };
                self.anchor_pos = 0;
                self.anchor_at = now;
            }
        }
    }
}

/* --------------------------------- State ---------------------------------- */

pub struct NowPlayingState {
    fixture: Option<Mutex<FixtureSession>>,
    #[cfg(windows)]
    smtc: smtc::Smtc,
}

impl NowPlayingState {
    pub fn new(fixtures: bool) -> Self {
        Self {
            fixture: fixtures.then(|| Mutex::new(FixtureSession::new(epoch_ms()))),
            #[cfg(windows)]
            smtc: smtc::Smtc::default(),
        }
    }

    fn read(&self) -> Option<NowPlaying> {
        if let Some(f) = &self.fixture {
            return Some(f.lock().unwrap().read(epoch_ms()));
        }
        #[cfg(windows)]
        {
            self.smtc.read()
        }
        #[cfg(not(windows))]
        {
            None
        }
    }

    fn control(&self, action: Control) -> bool {
        if let Some(f) = &self.fixture {
            f.lock().unwrap().control(action, epoch_ms());
            return true;
        }
        #[cfg(windows)]
        {
            self.smtc.control(action)
        }
        #[cfg(not(windows))]
        {
            let _ = action;
            false
        }
    }
}

/// What another app is playing right now, or null.
#[tauri::command]
pub async fn now_playing(app: AppHandle) -> Result<Option<NowPlaying>, String> {
    // WinRT calls block; keep them off the async runtime's worker threads.
    tauri::async_runtime::spawn_blocking(move || app.state::<NowPlayingState>().read())
        .await
        .map_err(|e| e.to_string())
}

/// Play/pause, next or previous in the followed app.
#[tauri::command]
pub async fn now_playing_control(app: AppHandle, action: String) -> Result<bool, String> {
    let action = Control::parse(&action).ok_or_else(|| format!("unknown action {action}"))?;
    tauri::async_runtime::spawn_blocking(move || app.state::<NowPlayingState>().control(action))
        .await
        .map_err(|e| e.to_string())
}

/* ------------------------------ Windows SMTC ------------------------------ */

#[cfg(windows)]
mod smtc {
    use std::sync::Mutex;

    use base64::Engine;
    use windows::core::Result;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as SessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties as MediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::{Buffer, DataReader, InputStreamOptions};

    use super::{app_display_name, epoch_ms, filetime_to_epoch_ms, is_own_session, session_score, Control, NowPlaying};

    /// Album art larger than this is skipped (it travels as a data: URL).
    const MAX_ART_BYTES: u64 = 256 * 1024;

    #[derive(Default)]
    pub struct Smtc {
        manager: Mutex<Option<SessionManager>>,
        /// (song key, data URL) of the last thumbnail, so art is read once per song.
        art: Mutex<Option<(String, Option<String>)>>,
        /// App id of the session we last reported (controls go there).
        followed: Mutex<Option<String>>,
    }

    fn own_exe() -> String {
        std::env::current_exe()
            .ok()
            .and_then(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_default()
    }

    fn is_playing(session: &Session) -> bool {
        session
            .GetPlaybackInfo()
            .and_then(|i| i.PlaybackStatus())
            .map(|s| s == Status::Playing)
            .unwrap_or(false)
    }

    fn read_thumbnail(props: &MediaProperties) -> Result<Option<String>> {
        let stream = props.Thumbnail()?.OpenReadAsync()?.join()?;
        let size = stream.Size()?;
        if size == 0 || size > MAX_ART_BYTES {
            return Ok(None);
        }
        let mime = stream.ContentType()?.to_string();
        let mime = if mime.starts_with("image/") { mime } else { "image/jpeg".to_string() };
        let buffer = Buffer::Create(size as u32)?;
        let filled = stream.ReadAsync(&buffer, size as u32, InputStreamOptions::None)?.join()?;
        let len = filled.Length()? as usize;
        let mut bytes = vec![0u8; len];
        DataReader::FromBuffer(&filled)?.ReadBytes(&mut bytes)?;
        Ok(Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))))
    }

    impl Smtc {
        fn manager(&self) -> Result<SessionManager> {
            let mut slot = self.manager.lock().unwrap();
            if let Some(m) = slot.as_ref() {
                return Ok(m.clone());
            }
            let m = SessionManager::RequestAsync()?.join()?;
            *slot = Some(m.clone());
            Ok(m)
        }

        fn sessions(&self) -> Result<Vec<(String, Session)>> {
            let own = own_exe();
            let list = self.manager()?.GetSessions()?;
            let mut out = Vec::new();
            for i in 0..list.Size()? {
                let s = list.GetAt(i)?;
                let id = s.SourceAppUserModelId()?.to_string();
                if !is_own_session(&id, &own) {
                    out.push((id, s));
                }
            }
            Ok(out)
        }

        fn pick(&self) -> Result<Option<(String, Session)>> {
            let current = self
                .manager()?
                .GetCurrentSession()
                .ok()
                .and_then(|s| s.SourceAppUserModelId().ok())
                .map(|h| h.to_string());
            let mut best: Option<(i32, String, Session)> = None;
            for (id, s) in self.sessions()? {
                let score = session_score(&id, is_playing(&s), current.as_deref() == Some(id.as_str()));
                if best.as_ref().is_none_or(|(b, _, _)| score > *b) {
                    best = Some((score, id, s));
                }
            }
            Ok(best.map(|(_, id, s)| (id, s)))
        }

        fn try_read(&self) -> Result<Option<NowPlaying>> {
            let Some((app_id, session)) = self.pick()? else {
                *self.followed.lock().unwrap() = None;
                return Ok(None);
            };
            let props = session.TryGetMediaPropertiesAsync()?.join()?;
            let title = props.Title()?.to_string();
            if title.trim().is_empty() {
                return Ok(None);
            }
            let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
            let album = props.AlbumTitle().ok().map(|h| h.to_string()).filter(|a| !a.trim().is_empty());

            let timeline = session.GetTimelineProperties()?;
            let start = timeline.StartTime()?.Duration;
            let end = timeline.EndTime()?.Duration;
            let position = timeline.Position()?.Duration;
            let duration_ms = (end > start).then(|| ((end - start) / 10_000) as u64);
            let position_ms = ((position - start).max(0) / 10_000) as u64;
            let now = epoch_ms();
            let sampled_at = filetime_to_epoch_ms(timeline.LastUpdatedTime()?.UniversalTime)
                .filter(|t| *t <= now + 5_000)
                .unwrap_or(now);

            let key = format!("{app_id}\u{1}{title}\u{1}{artist}");
            let artwork_url = {
                let mut cache = self.art.lock().unwrap();
                match cache.as_ref() {
                    Some((k, url)) if *k == key => url.clone(),
                    _ => {
                        let url = read_thumbnail(&props).ok().flatten();
                        *cache = Some((key, url.clone()));
                        url
                    }
                }
            };

            *self.followed.lock().unwrap() = Some(app_id.clone());
            Ok(Some(NowPlaying {
                app: app_display_name(&app_id),
                app_id,
                title,
                artist,
                album,
                duration_ms,
                position_ms,
                sampled_at,
                playing: is_playing(&session),
                artwork_url,
            }))
        }

        pub fn read(&self) -> Option<NowPlaying> {
            self.try_read().ok().flatten()
        }

        fn try_control(&self, action: Control) -> Result<bool> {
            let followed = self.followed.lock().unwrap().clone();
            let session = match followed {
                Some(id) => self.sessions()?.into_iter().find(|(sid, _)| *sid == id).map(|(_, s)| s),
                None => self.pick()?.map(|(_, s)| s),
            };
            let Some(session) = session else { return Ok(false) };
            let op = match action {
                Control::PlayPause => session.TryTogglePlayPauseAsync()?,
                Control::Next => session.TrySkipNextAsync()?,
                Control::Previous => session.TrySkipPreviousAsync()?,
            };
            op.join()
        }

        pub fn control(&self, action: Control) -> bool {
            self.try_control(action).unwrap_or(false)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn display_names() {
        assert_eq!(app_display_name("Spotify.exe"), "Spotify");
        assert_eq!(app_display_name("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), "Spotify");
        assert_eq!(app_display_name("Chrome"), "Google Chrome");
        assert_eq!(app_display_name("MSEdge"), "Microsoft Edge");
        assert_eq!(app_display_name("308046B0AF4A39CB"), "Firefox");
        assert_eq!(app_display_name("Chrome._crx_cinhimbnkkaeohfgghhklpknlkffjgod"), "YouTube Music");
        assert_eq!(app_display_name("Contoso.Player_abc!App"), "App");
        assert_eq!(app_display_name("myplayer.exe"), "Myplayer");
    }

    #[test]
    fn own_session_is_ignored() {
        assert!(is_own_session("Lyrix.exe", "lyrix-desktop.exe"));
        assert!(is_own_session("lyrix-desktop.exe", "lyrix-desktop.exe"));
        assert!(is_own_session("msedgewebview2.exe", "Lyrix.exe"));
        assert!(!is_own_session("Spotify.exe", "lyrix-desktop.exe"));
    }

    #[test]
    fn playing_spotify_wins() {
        let paused_spotify = session_score("Spotify.exe", false, true);
        let playing_chrome = session_score("Chrome", true, false);
        let playing_spotify = session_score("Spotify.exe", true, false);
        assert!(playing_chrome > paused_spotify);
        assert!(playing_spotify > playing_chrome);
    }

    #[test]
    fn filetime_conversion() {
        // 2026-01-01T00:00:00Z
        assert_eq!(filetime_to_epoch_ms(134_116_992_000_000_000), Some(1_767_225_600_000));
        assert_eq!(filetime_to_epoch_ms(0), None);
    }

    #[test]
    fn fixture_session_advances_and_switches_songs() {
        let mut f = FixtureSession::new(1_000_000);
        let a = f.read(1_000_000);
        assert_eq!((a.title.as_str(), a.position_ms, a.playing), ("Neon Harbor", 38_000, true));
        assert_eq!(f.read(1_005_000).position_ms, 43_000);
        f.control(Control::PlayPause, 1_005_000);
        assert_eq!(f.read(1_009_000).position_ms, 43_000);
        f.control(Control::PlayPause, 1_009_000);
        // Past the end of Neon Harbor (214 s) → Paper Planets.
        let b = f.read(1_009_000 + 214_000);
        assert_eq!(b.title, "Paper Planets");
        assert!(b.position_ms < 186_000);
        f.control(Control::Previous, 1_224_000);
        assert_eq!(f.read(1_224_000).title, "Neon Harbor");
        assert_eq!(f.read(1_224_000).position_ms, 0);
        let json = serde_json::to_value(f.read(1_224_000)).unwrap();
        assert!(json.get("positionMs").is_some() && json.get("sampledAt").is_some() && json.get("appId").is_some());
        assert!(json.get("artworkUrl").is_none());
    }
}
