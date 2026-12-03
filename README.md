<p align="center">
  <img src="assets/brand/icon-rounded.svg" width="96" height="96" alt="Lyrix icon">
</p>

<h1 align="center">Lyrix</h1>
<p align="center"><b>Every word, right on time.</b><br>
Music search and time-synced lyrics for <b>Windows 10/11</b>, <b>iPhone</b> and <b>Android</b>, with your favorites and playlists synced between them.<br>
100% free: no subscriptions, no paid API keys, no paid hosting.</p>

---

| | Windows | iPhone | Android |
| --- | --- | --- | --- |
| Tech | **Tauri 2 (Rust)** + React + TypeScript | **Expo / React Native** + TypeScript | Same app as iPhone (**Expo / React Native**) |
| UI | Frameless custom window, Mica/Acrylic, sidebar + player bar, keyboard-first | Liquid Glass tab bar and controls, native stacks and search, haptics, sheets | Material 3: navigation bar, bottom sheets, dialogs, ripples, edge to edge, back gesture |
| Download | [`Lyrix-Setup.exe`](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-Setup.exe) (installer) and [`Lyrix-Portable.exe`](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-Portable.exe) | [`Lyrix-unsigned.ipa`](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-unsigned.ipa) → install free with Sideloadly/AltStore | [`Lyrix.apk`](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix.apk) → open it on the phone and install |
| Guide | [docs/WINDOWS.md](docs/WINDOWS.md) | [docs/IOS.md](docs/IOS.md) | [docs/ANDROID.md](docs/ANDROID.md) |

All apps share one design system, brand, domain model, music/lyrics clients,
account system and sync engine (`packages/shared`). Each UI is built for its own
platform: the iPhone and Android apps are one Expo codebase that speaks Liquid
Glass on iOS and Material 3 on Android.

## Features

- **Search** any song (iTunes Search API) and browse the **Top Songs** chart.
- **Time-synced lyrics** (LRCLIB): karaoke-style highlighting, smooth auto-scroll,
  tap or click a line to jump, ±offset, three text sizes, and plain-text fallback.
- **Full songs, free**: the whole song plays in YouTube's official player with the lyrics
  in sync (Windows, iPhone, Android). It works out of the box with Lyrix's built-in
  YouTube API key; your own free key or a pasted YouTube / YouTube Music link works too. See [docs/FULL-SONGS.md](docs/FULL-SONGS.md).
- **Spotify & co. on Windows**: play music in Spotify (free or Premium), YouTube Music in
  the browser or most other players, and Lyrix shows the synced lyrics for what's playing.
- **Open in** Spotify, YouTube Music, YouTube or Apple Music from any song.
- **Sing-along clock**: follow the lyrics in real time while the song plays anywhere.
- **Local files**: open an MP3/FLAC/M4A on Windows, or import one on your phone. The real
  audio drives the lyrics, so sync is exact.
- **30-second previews** of any track.
- **Favorites, playlists and history**, offline-first.
- **Accounts and sync** between Windows, iPhone and Android. The sync server is built into the
  Windows app ("Host sync on this PC"), so there's no cloud bill. See
  [docs/SYNC-SERVER.md](docs/SYNC-SERVER.md).
- Dark and light themes, the same brand and motion language on every platform.

## Get the apps (free)

Every version is on the **[Releases page](https://github.com/muzikadritri/Lyrix/releases/latest)**: the Windows installer and portable
`.exe`, the Android `.apk` and the iPhone `.ipa`, each with its SHA-256 checksum. No
GitHub account is needed to download them. Builds of every commit are also under
**Actions →** the platform's build **→ Artifacts** (that needs a GitHub login).

**Windows:** download [**`Lyrix-Setup.exe`**](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-Setup.exe) (installer) or
[**`Lyrix-Portable.exe`**](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-Portable.exe) (no install).
Nothing else needs to be installed: the installer adds Microsoft's WebView2
automatically on the rare Windows 10 PC that lacks it.

> The `.exe` isn't code-signed (a certificate costs money), so Windows SmartScreen
> may say "Windows protected your PC". Click **More info → Run anyway**.

**iPhone:** download [**`Lyrix-unsigned.ipa`**](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-unsigned.ipa), then sideload it
with your free Apple ID using Sideloadly or AltStore. Step-by-step instructions are in
[docs/IOS.md](docs/IOS.md#0-the-100-free-way-to-get-lyrix-on-your-iphone).
Publishing on the App Store needs Apple's paid developer program. The project is
ready for that (EAS Build/Submit), but personal use never needs it.

**Android:** download [**`Lyrix.apk`**](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix.apk) on the phone. Open it, allow installing from that
source, and tap **Install** (if Play Protect says "Unknown app", choose **Install anyway**).
Step-by-step instructions, updates and signing with your own key are in
[docs/ANDROID.md](docs/ANDROID.md#0-the-100-free-way-to-get-lyrix-on-your-android-phone).
The Play Store is optional (a one-time developer fee) and never needed for personal use.

## Build it yourself

Requirements: **Node.js 22.13+** and **Rust** (stable, via rustup). On Windows,
also the Visual Studio C++ Build Tools (the Tauri prerequisites).

```bash
npm install                      # all workspaces

# Windows app
npm run desktop:dev              # run with hot reload
npm run desktop:dist             # → target/release/bundle/nsis/*-setup.exe (+ target/release/Lyrix.exe)

# iPhone and Android app
cd apps/mobile && npx expo start # Expo dev server (i: iOS Simulator on a Mac, a: Android emulator)
# Android APK (JDK 17 + Android SDK): npx expo prebuild -p android, then ./gradlew assembleRelease in android/

# Sync server (standalone)
npm run server:start             # cargo run -p lyrix-sync --release → http://localhost:8787

# Quality
npm test                         # shared unit tests + Rust server tests + end-to-end sync tests
npm run typecheck
cargo clippy --workspace
```

### Publishing a release

Push a tag that starts with `v` (for example `v1.1.0`). The Windows, Android and iOS
workflows build, test and attach `Lyrix-Setup.exe`, `Lyrix-Portable.exe`, `Lyrix.apk`
and `Lyrix-unsigned.ipa` (plus checksums) to the GitHub Release of that tag, using
[`.github/release-notes.md`](.github/release-notes.md) as its description. Bump
`version` in `apps/desktop/src-tauri/tauri.conf.json` and `apps/mobile/app.json`
first. Android's version code is the workflow run number, so every build installs
over the previous one.

## Project structure

```
Lyrix/
├── packages/shared/      design tokens, types, music & lyrics API, LRC parser, library + sync engine (TS)
├── apps/desktop/         Windows app: React UI (src/renderer) + Rust backend (src-tauri)
├── apps/mobile/          iPhone + Android app: Expo Router screens, Liquid Glass (iOS) and Material 3 (Android) components
├── crates/lyrix-sync/    sync server in Rust (axum + SQLite): library, binary, Dockerfile, e2e tests
├── assets/brand/         logo and icon sources (SVG); `npm run brand:render` regenerates all icons
├── scripts/              icon rendering, Windows UI and Android emulator smoke tests
├── docs/                 ARCHITECTURE, WINDOWS, IOS, ANDROID, SYNC-SERVER guides
└── .github/workflows/    CI, Windows installer build, iOS build, Android APK build
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit together.

## Data sources & licensing

- Song search, charts, artwork and previews: Apple's public iTunes Search API and
  marketing RSS feeds (free, no key).
- Lyrics: [LRCLIB](https://lrclib.net), a free community lyrics database (no key).
- Full songs: YouTube's official embedded player; matching uses the YouTube Data API v3
  with your own free key (optional). Lyrix never downloads audio or blocks ads.
- Lyrics are copyrighted by their authors. Lyrix is fine for personal use. A
  commercial App Store release should license lyrics from a provider (see
  [docs/IOS.md](docs/IOS.md#content-licensing-read-before-submitting)).
- The demo/test fixtures in `packages/shared/src/fixtures.ts` are fictional songs
  with original lyrics written for this project.
