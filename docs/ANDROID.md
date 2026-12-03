# Lyrix for Android: install, build & Play Store

The Android app is the same app as the iPhone one: `apps/mobile`, Expo SDK 58
(React Native 0.88, TypeScript, expo-router). On Android it speaks **Material 3**
instead of Liquid Glass (section 1). The native Gradle project is generated from
`app.json` by `expo prebuild` (Continuous Native Generation), so `android/` is
never committed.

| You want | Use | Needs |
| --- | --- | --- |
| **Free:** install Lyrix on your phone | `Lyrix.apk` from GitHub Actions (section 0) | Nothing |
| Build the APK yourself | `expo prebuild` + `./gradlew assembleRelease` (section 2) | JDK 17 and the Android SDK |
| Run it in development | `npx expo run:android` | An emulator, or a phone with USB debugging |
| Updates that install over each other, signed by you | Your own keystore (section 3) | `keytool` (comes with the JDK) |
| Publish on Google Play (optional) | `eas build -p android --profile production` + `eas submit` (section 5) | A Google Play developer account (one-time fee) |

Lyrix runs on **Android 7.0 or later** (API 24+), on phones with 64-bit or 32-bit
ARM chips, and on x86_64 emulators and Chromebooks.

## 0. The 100% free way to get Lyrix on your Android phone

Nothing here costs money, and you don't need a Google developer account.

1. **Get the APK (built for free by GitHub Actions):** open the
   **[latest release](https://github.com/muzikadritri/Lyrix/releases/latest)** on the phone and download **`Lyrix.apk`**
   ([direct link](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix.apk)). Builds of every commit are also under
   **Actions → Android build →** a green run **→ Artifacts → `Lyrix-apk`** (unzip it;
   that needs a GitHub login). Actions minutes are free for public repositories.
2. **Copy it to the phone** (USB, cloud drive, or download it on the phone) and tap it
   in **Files** or in the browser's downloads.
3. **Allow installing from that app.** The first time, Android says that for your
   security the phone isn't allowed to install unknown apps from this source. Tap
   **Settings**, turn on **Allow from this source**, go back and tap **Install**.
4. **Google Play Protect** may show "Unknown app" or "App scanned by Play Protect",
   because Lyrix doesn't come from the Play Store and Google hasn't seen this build
   before. Tap **More details → Install anyway** (or **Install without scanning**). If
   it offers to send the app for a scan, that is fine too.

That's it: Lyrix is in the app drawer, with a themed icon if you use Material You
icon theming.

### Updates

Install a newer `Lyrix.apk` the same way. It replaces the old one and keeps your
library and settings, **as long as both APKs are signed with the same key**:

- Every CI build counts as newer than the previous one (its version code is the
  workflow run number), so a later build always installs over an earlier one.
- Without the `ANDROID_KEYSTORE_*` secrets (section 3), CI signs with the debug key
  that every React Native template ships. Those builds update each other fine, but
  that key is public, so anyone could sign an APK that installs over yours. For an
  app you keep, set up your own key: it takes five minutes.
- Switching keys (for example from a debug-signed build to your own key) means
  uninstalling first, which deletes the app's data. Sign in to your sync server
  before you do, and your favorites and playlists come back after you sign in again.
- "App not installed" when updating means the signatures differ or the new APK has
  a lower version code (a local build uses version code 1: uninstall first, or
  build with `-PLYRIX_VERSION_CODE=<higher number>`).

## 1. Lyrix on Android

The shared core, library, accounts and sync are the same on every platform. The
interface follows Android's conventions:

- **Material 3 throughout:** a navigation bar with a pill indicator behind the
  selected (filled) icon, flat top app bars with left-aligned titles, a search bar
  pinned above the results, tonal surfaces instead of glass, bottom sheets for menus,
  Material dialogs for prompts and confirmations, snackbars, segmented buttons,
  outlined text fields, Material switches and ripples on everything you can tap.
- **Material Symbols** icons (outlined, filled for selected states), one icon set
  behind a single `Icon` component (`src/components/icons.ts`); SF Symbols on iPhone.
- **Roboto** type ramp and Ember as the accent, also in native widgets (text
  selection handles, cursor, pull-to-refresh).
- **Edge to edge** under transparent status and navigation bars, with icons that
  follow light/dark mode; the lyrics player always uses light system bars.
- **Back button and gesture:** clears the search before leaving the tab, leaves a
  playlist's edit mode, closes the lyrics player and the account screen.
- **System haptics** through Android's own feedback constants (they follow the
  phone's "Touch feedback" setting and need no vibration permission). They can be
  turned off in **Settings → Haptics**.
- **Media controls:** an imported audio file keeps playing with the screen off,
  with controls in the notification shade and on the lock screen.
- Light, dark or system appearance, portrait on phones (as on iPhone).

Permissions in the APK (the workflow prints the final list):

| Permission | Why |
| --- | --- |
| `INTERNET` | Search, charts, lyrics, sync |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | Keep an imported song playing in the background with media controls (expo-audio) |
| `MODIFY_AUDIO_SETTINGS` | Audio focus for playback (expo-audio) |

Microphone, storage, vibration, overlay and biometric permissions are explicitly
blocked in `app.json`. Opening an audio file uses the system file picker, which
needs no storage permission.

**Sync over plain HTTP:** the sync server normally runs on your PC at an address
such as `http://192.168.1.20:8787`. Android blocks unencrypted HTTP by default, so
Lyrix allows it (`usesCleartextTraffic`). Every public service Lyrix talks to
uses HTTPS anyway.

## 2. Build it yourself

You need:

- **Node.js 22.13+**
- **JDK 17** (for example [Temurin 17](https://adoptium.net)). The Android Gradle
  Plugin 9.2 that React Native 0.88 uses requires JDK 17; it is also its default.
- **The Android SDK**: easiest through [Android Studio](https://developer.android.com/studio)
  (SDK Manager). Set `ANDROID_HOME` (Windows: `%LOCALAPPDATA%\Android\Sdk`, macOS:
  `~/Library/Android/sdk`, Linux: `~/Android/Sdk`). The build uses SDK platform 37,
  build tools 37.0.0 and NDK 27.1.12297006; Gradle downloads whatever is missing
  once you have accepted the SDK licences (`sdkmanager --licenses`).

```bash
# repository root
npm install

cd apps/mobile
npx expo prebuild --platform android --clean   # writes android/ (git-ignored)
cd android
./gradlew assembleRelease                      # Windows: gradlew.bat assembleRelease
# → app/build/outputs/apk/release/app-release.apk (one APK for every ABI)

adb install -r app/build/outputs/apk/release/app-release.apk   # phone with USB debugging
```

Gradle 9.4.1 comes with the generated wrapper (`gradlew`), so you don't install
Gradle yourself. The first build downloads a few GB of dependencies and takes a
while; later builds are much faster. If Gradle runs out of memory, raise
`org.gradle.jvmargs` in `android/gradle.properties` (CI uses `-Xmx4g`).

Development builds with hot reload:

```bash
cd apps/mobile
npx expo run:android      # builds a debug app, installs it on the emulator or phone, starts Metro
npx expo start            # later: press "a" to open it again
```

To work in Android Studio, open `apps/mobile/android` after `expo prebuild`.
Change native settings in `app.json` (or `plugins/withLyrixAndroid.js`) and run
prebuild again rather than editing `android/` by hand.

The web preview can show the Android design for quick layout checks:
`npx expo start --web`, then open `http://localhost:8081/?ui=material`.

## 3. Your own signing key

Create a keystore once and keep it (and its password) somewhere safe. If you lose
it, installed copies can't be updated any more; you'd have to uninstall them.

```bash
keytool -genkeypair -v -storetype PKCS12 -keystore lyrix-release.jks \
  -alias lyrix -keyalg RSA -keysize 4096 -validity 10000
```

**For GitHub Actions**, add four repository secrets under **Settings → Secrets and
variables → Actions → New repository secret**:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | The keystore as base64: `base64 -w0 lyrix-release.jks` (macOS: `base64 -i lyrix-release.jks`; PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("lyrix-release.jks"))`) |
| `ANDROID_KEYSTORE_PASSWORD` | The keystore password |
| `ANDROID_KEY_ALIAS` | `lyrix` (the `-alias` above) |
| `ANDROID_KEY_PASSWORD` | The key password (for a PKCS12 keystore, the same as the keystore password) |

The next run signs `Lyrix.apk` with your key. Without the secrets the workflow
still works, signs with the debug key and says so in a warning.

**For local builds**, put the same values in `~/.gradle/gradle.properties` (never in
the repository):

```properties
LYRIX_UPLOAD_STORE_FILE=/absolute/path/to/lyrix-release.jks
LYRIX_UPLOAD_STORE_PASSWORD=…
LYRIX_UPLOAD_KEY_ALIAS=lyrix
LYRIX_UPLOAD_KEY_PASSWORD=…
```

`./gradlew assembleRelease` then prints `Lyrix: signing release builds with …`.
The wiring lives in `apps/mobile/plugins/withLyrixAndroid.js`. To check which key
signed an APK: `apksigner verify --print-certs Lyrix.apk` (in the SDK's
`build-tools/<version>/`).

## 4. Building in GitHub Actions

`.github/workflows/android.yml` runs on every push that touches the app, on a free
`ubuntu-latest` runner:

1. `npm ci`, the TypeScript check and `expo prebuild --platform android`
2. `./gradlew assembleRelease` on **JDK 17 (Temurin)** with Gradle's dependency
   and build caches, producing one universal **`Lyrix.apk`** (arm64-v8a,
   armeabi-v7a, x86_64; Hermes; R8-minified), signed as described in section 3
3. a smoke test on an **Android 14 emulator**: install, launch, open search, a song's
   lyrics, a full song in YouTube's real player (through a `lyrix://song` link), the
   library, settings and the account screen through deep links and taps, in dark and
   light mode. The job fails if Lyrix crashes or its process dies, and
   prints the relevant logcat lines (`scripts/android-smoke-test.sh`)

Artifacts: **`Lyrix-apk`** (`Lyrix.apk` plus its SHA-256) and
**`android-emulator-screenshots`**. The screenshots are also printed into the job
log as small base64 JPEGs. Pushing a tag such as `v1.0.0` attaches `Lyrix.apk` to the
GitHub Release, with the tag as the version name.

## 5. Google Play (optional)

Using Lyrix yourself never needs the Play Store. If you want to publish it:

- Google Play Console registration costs a **one-time fee** (US$25 at the time of
  writing); there is no yearly fee. New personal developer accounts must first run a
  closed test with a group of testers before they can publish to everyone.
- Play wants an **Android App Bundle** (`.aab`), signed with an upload key, and
  re-signs it with **Play App Signing**. The `production` EAS profile builds one:

  ```bash
  cd apps/mobile
  eas login && eas init
  eas build --platform android --profile production   # .aab, version code auto-incremented
  eas submit --platform android --profile production  # needs a Google Play service-account key
  ```

  Put the path of the service-account JSON key in `eas.json` →
  `submit.production.android.serviceAccountKeyPath`. The `preview` profile builds an
  installable `.apk` instead (`npm run build:android:preview`). Without EAS,
  `./gradlew bundleRelease` with your upload key (section 3) makes the `.aab` too.
- Change the package name `app.lyrix.mobile` in `app.json` to one you own before
  your first upload: it can never change afterwards.
- Fill in the **Data safety** form: email address and name, when the sync account is
  used, for app functionality, not shared, no tracking.
- Lyrics are copyrighted. The licensing notes in
  [IOS.md](IOS.md#content-licensing-read-before-submitting) apply to Google Play too.

## 6. Configuration reference

| Setting | Where |
| --- | --- |
| Package name, version code | `app.json` → `expo.android.package`, `expo.android.versionCode` (CI and EAS override the version code) |
| Icon (adaptive: foreground, background, monochrome) | `npm run brand:render -- android` regenerates `assets/android-icon-*.png` from `assets/brand/icon.svg` |
| Permissions | `app.json` → `expo.android.permissions` / `blockedPermissions` |
| Accent colour, window background, cleartext HTTP, ABIs, portrait, signing | `apps/mobile/plugins/withLyrixAndroid.js` |
| Navigation bar button contrast | `expo-navigation-bar` plugin (`enforceContrast: false`) and `<NavigationBar>` in `app/_layout.tsx` |
| Default sync server | env `EXPO_PUBLIC_LYRIX_SYNC_URL` |
