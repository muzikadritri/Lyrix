# Architecture

Lyrix is a monorepo: npm workspaces for the TypeScript parts and a Cargo
workspace (`Cargo.toml` at the root) for the Rust parts. The Windows app and the
phone app (iPhone and Android) share their
**brand, design tokens, domain model, music/lyrics clients, account system and
sync engine** through `@lyrix/shared`. Each platform builds its own UI on top,
designed for that platform rather than scaled up or down from the other.

```
Lyrix/
├── packages/shared/        @lyrix/shared: TypeScript, no platform deps
│   ├── src/tokens.ts       design system: palette, themes, type ramp, spacing, radii, motion
│   ├── src/types.ts        Track, Lyrics, Favorite, Playlist, Settings, sync protocol
│   ├── src/music.ts        iTunes Search + Apple Music charts + LRCLIB lyrics client
│   ├── src/lrc.ts          LRC parser, active-line search, karaoke progress
│   ├── src/library.ts      pure reducers for favorites/playlists/recents + LWW merge
│   ├── src/sync.ts         SyncClient (HTTP) + SyncEngine (background sync, offline queue)
│   ├── src/store.ts        observable stores + persistence adapters
│   ├── src/core.ts         LyrixCore: the app controller both platforms instantiate
│   ├── src/playback.ts     PlaybackClock for sing-along mode
│   ├── src/react.ts        useStore / useSyncStatus hooks (@lyrix/shared/react)
│   ├── src/fixtures.ts     offline demo data (fictional songs) for tests & screenshots
│   └── test/               Vitest unit tests
├── apps/desktop/           Windows app: Tauri 2 (Rust) + React + Vite
│   └── src-tauri/          Rust backend: window, storage, HTTP, tray, audio tags, embedded sync host
├── apps/mobile/            iPhone + Android app: Expo (React Native) + expo-router
├── crates/lyrix-sync/      account + sync server (Rust: axum + SQLite), standalone or embedded
├── assets/brand/           logo/icon sources (SVG) → scripts/render-brand.mjs
├── docs/                   guides (this file, Windows, iOS, Android, sync server)
└── .github/workflows/      CI, Windows installer build, iOS Xcode/EAS builds, Android APK build
```

## Shared core

`LyrixCore` (in `packages/shared/src/core.ts`) is created once per app with
platform adapters:

| Adapter | Windows | iPhone | Android |
| --- | --- | --- | --- |
| `storage` (library, settings) | JSON files in `%APPDATA%\app.lyrix.desktop` via Rust commands (atomic writes) | AsyncStorage | AsyncStorage |
| `secureStorage` (session token) | same JSON store | Keychain (`expo-secure-store`) | Android Keystore-encrypted storage (`expo-secure-store`) |
| `http` (music & lyrics APIs) | Rust `reqwest` via a Tauri command (no CORS, host allowlist) | `fetch` | `fetch` |
| `fetchImpl` (sync server) | renderer `fetch` | `fetch` | `fetch` (plain HTTP allowed for the LAN sync server) |

UI code subscribes with `useStore(core.library, selector)` and calls actions
such as `core.toggleFavorite(track)`, `core.createPlaylist(name)`,
`core.signIn(...)` and `core.syncNow()`. All persistence and sync bookkeeping
happens inside the core, so both apps behave the same way.

## Music & lyrics data

- **Search** uses the iTunes Search API (`entity=song`): title, artist, album,
  600 px artwork, duration and a 30-second preview.
- **Charts** come from the Apple Music marketing RSS feed ("Most played"),
  enriched through iTunes lookup.
- **Lyrics** come from [LRCLIB](https://lrclib.net). Lookup first tries an exact
  match on title, artist, album and duration. If that fails, it runs a fuzzy search
  scored on title, artist and duration, and prefers time-synced lyrics.

None of these need API keys.

### Playback modes

Synced lyrics need a clock. Lyrix has three:

1. **Sing-along:** a virtual clock (`PlaybackClock`) runs over the full song length
   while the music plays on any device. Tap or click a line to resync, and nudge
   the offset ±0.5 s.
2. **Preview:** plays Apple's 30-second clip.
3. **Local file:** open an audio file on Windows, or import one on the phone. The real
   audio position drives the lyrics, so sync is exact. Embedded tags (title, artist,
   cover, lyrics) are read where available.

## Design system

`packages/shared/src/tokens.ts` is the single source of truth.

- **Color:** ink neutrals plus one accent, *Ember* (`#FF5C3D`), in dark and light
  themes. The lyrics screen always uses an "immersive" palette over blurred artwork.
- **Type:** one ramp (display → caption, plus a lyric style). Windows resolves it
  to Segoe UI Variable and iPhone to SF Pro, the native optical-size-aware system faces.
  Android maps the same roles onto Roboto with Material 3 sizes and tracking.
- **Shape:** 4-pt spacing scale, radii from 6 to 28 plus a pill radius, artwork radii.
- **Motion:** shared durations and easing curves (used as CSS cubic-béziers on desktop),
  plus spring presets (`snappy`, `gentle`, `lyric`) used by Motion on Windows and
  Reanimated on the phone.
- **Brand:** the "lyrics sheet" mark is three lines with the middle one
  karaoke-filled in Ember. Sources are in `assets/brand/`; `npm run brand:render`
  regenerates `icon.ico`, the iOS icon, the Android adaptive icon layers
  (foreground, background, monochrome) and the splash image.

Platform adaptations:

- **Windows:** a Tauri 2 app with a Rust backend and the system WebView2. Small
  installer, low memory use, fast start. Frameless window with a custom title bar
  and window controls, Mica/Acrylic backdrop on Windows 11, sidebar and player-bar
  layout, keyboard shortcuts, taskbar progress, media keys and the system media
  flyout (Media Session), tray, single instance, persisted window bounds, and a
  built-in sync host.
- **iPhone:** Liquid Glass tab bar and controls (`expo-glass-effect` on iOS 26, with
  a blur fallback), native large-title stacks, the native search bar, SF Symbols,
  a sheet-presented lyrics screen with swipe-to-dismiss, haptics, safe areas,
  dark mode and touch-first layouts.
- **Android:** the same Expo app in Material 3. Components branch on one flag
  (`material` in `apps/mobile/src/lib/platform.ts`): a navigation bar with a pill
  indicator, flat top app bars, a pinned search bar, tonal surfaces instead of
  glass, bottom sheets, dialogs and snackbars, ripples, Material Symbols (one
  `Icon` component; SF Symbols on iOS via `Icon.ios.tsx`), system haptic
  constants, edge to edge, the hardware back button and gesture, and media
  controls in the notification shade. iOS-only APIs (`ActionSheetIOS`,
  `Alert.prompt`, form sheets, the native search bar) have Material
  replacements. The web preview shows this design with `?ui=material`.

## Sync

See [SYNC-SERVER.md](SYNC-SERVER.md#sync-protocol). In short: offline-first,
per-entity last-write-wins with tombstones, cursor-based delta pulls and a guest
library that merges on sign-in. The server is Rust (`crates/lyrix-sync`). The Windows
app embeds it ("Host sync on this PC"), so syncing needs no paid hosting. The
end-to-end test in `crates/lyrix-sync/e2e/server.test.ts` runs a "desktop" core and
a "phone" core against the real binary.

## Testing

```bash
npm test                             # shared (Vitest) + sync server (cargo test + e2e)
npm run typecheck                    # every TypeScript workspace
cargo clippy --workspace             # Rust: desktop backend + sync server
npm run build:renderer -w @lyrix/desktop                    # Windows UI bundle
(cd apps/mobile && EXPO_OFFLINE=1 npx expo export -p ios)       # iOS Hermes bundle
(cd apps/mobile && EXPO_OFFLINE=1 npx expo export -p android)   # Android Hermes bundle
```

CI runs all of these on every push. The Windows, iOS and Android workflows also
build the real binaries on Windows, macOS and Linux runners and run them (see
[WINDOWS.md](WINDOWS.md), [IOS.md](IOS.md) and [ANDROID.md](ANDROID.md)).
