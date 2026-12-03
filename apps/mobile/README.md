# Lyrix for iPhone and Android

Expo SDK 58 · React Native 0.88 · expo-router · TypeScript. Bundle id / package `app.lyrix.mobile`, URL scheme `lyrix://`. iOS 16.4+ (iPhone only) and Android 7.0+.

One codebase, two design languages: Liquid Glass and SF Symbols on iOS, Material 3 on Android. Components branch on `material` from `src/lib/platform.ts`; the iOS rendering is unchanged by the Android work. Android details, the free APK and signing: [docs/ANDROID.md](../../docs/ANDROID.md).

## Run

From the repo root, after `npm install`:

```sh
cd apps/mobile
npx expo start            # Expo Go / simulator
npm run ios               # local native build (macOS + Xcode)
npm run android           # local native build on an emulator or phone (JDK 17 + Android SDK)
npm run web               # browser preview of the same UI (add ?ui=material for the Android design)
npm run typecheck
```

The app uses the shared core in `packages/shared` (music search, synced lyrics, library, account and sync) straight from TypeScript source.

## Sync server

Favorites and playlists sync through the free Lyrix sync server. Usually you run it from Lyrix for Windows ("Host sync on this PC"), then enter the address it shows, such as `http://192.168.1.20:8787`, in **Settings → Sign in**. Plain `http://` works on the local network: the app sets `NSAllowsLocalNetworking` and asks for local network access the first time it connects.

To pre-fill the address in a build, set `EXPO_PUBLIC_LYRIX_SYNC_URL` (in `eas.json` → `build.base.env`, or in your shell for `expo start`).

## Build for devices and the App Store (EAS)

```sh
npm i -g eas-cli
eas login
eas init                                  # links the project and writes extra.eas.projectId to app.json
npm run build:ios:simulator               # .app for the iOS Simulator
npm run build:ios:preview                 # ad-hoc .ipa for registered devices
npm run build:ios                         # App Store .ipa (build number auto-increments)
npm run submit:ios                        # upload to App Store Connect
```

Before `submit:ios`, replace the `REPLACE_WITH_…` values in `eas.json` → `submit.production.ios` with your Apple ID, App Store Connect app id and team id. EAS manages signing certificates and provisioning profiles for you.

To get an Xcode project instead: `npx expo prebuild --platform ios --clean` writes `ios/Lyrix.xcworkspace` (scheme `Lyrix`), then `cd ios && pod install`. `ios/` is generated and git-ignored.

Android:

```sh
npm run build:android:preview             # EAS: installable .apk
npm run build:android                     # EAS: Play Store .aab (version code auto-increments)
npm run submit:android                    # upload to Google Play (set submit.production.android in eas.json)
```

Without EAS: `npx expo prebuild --platform android --clean`, then `cd android && ./gradlew assembleRelease` → `android/app/build/outputs/apk/release/app-release.apk`. `android/` is generated and git-ignored. GitHub Actions builds `Lyrix.apk` for free on every push (`.github/workflows/android.yml`).

## Native features (iOS)

- Liquid Glass (`expo-glass-effect`) on iOS 26 for the tab bar, mini player, player controls and pills, with a blur fallback on earlier iOS and when Reduce Transparency is on.
- Native large-title headers, a native search bar, a form-sheet account screen, SF Symbols, iOS action sheets and alerts.
- Haptics for selection, toggles, favorites and errors (can be turned off in Settings).
- Safe areas throughout; light, dark or system appearance.
- **Full songs** play in YouTube's official player above the lyrics (`src/player/YouTubePlayer.tsx`, a WebView loaded with the app ID as its base URL so YouTube gets the client identity it requires). Set a free key under **Settings → Full Songs**, or use **⋯ → Use a YouTube Link…** without one. See [docs/FULL-SONGS.md](../../docs/FULL-SONGS.md).
- Lyrics follow a sing-along clock, or the real audio when you open a file under **Settings → Play an Audio File**. Background audio and lock-screen controls work for local files. 30-second previews play when the catalog has one.
- Deep links: `lyrix://search`, `lyrix://library`, `lyrix://settings`, `lyrix://player`, and `lyrix://song?q=<artist and title>&youtube=<link>` (opens a song; with `youtube` it plays that video in full). On iOS, `xcrun simctl launch … -LyrixOpenRoute /search` opens a screen at start-up without the "Open in Lyrix?" prompt (used by CI).

## Android (Material 3)

- Navigation bar with a pill indicator, flat top app bars, a pinned search bar, tonal surfaces instead of glass, bottom sheets, dialogs, snackbars, segmented buttons, outlined text fields and ripples.
- Material Symbols through the same `Icon` component (`src/components/icons.ts` maps each name to an SF Symbol and a Material Symbol), preloaded behind the splash screen.
- System haptics (`performAndroidHapticsAsync`, no vibration permission), edge to edge with theme-aware system bars, hardware back (clears search, leaves edit mode), media controls for imported audio, portrait on phones.
- Adaptive icon with a monochrome layer for themed icons: `npm run brand:render -- android` from the repo root.
- Native details (accent colour, cleartext HTTP for the LAN sync server, ABIs, release signing) live in `plugins/withLyrixAndroid.js`.

## Screenshots

`screenshots/` holds captures of the web build at iPhone 15 Pro size, taken with fixture data. On a device the glass, headers and search bar are the native iOS versions.
