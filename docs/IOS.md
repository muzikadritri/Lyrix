# Lyrix for iPhone: build, install & App Store submission

The iPhone app lives in `apps/mobile`. It uses Expo SDK 58 (React Native 0.88,
TypeScript, expo-router) with **Continuous Native Generation**: the Xcode
project is generated from `app.json` by `expo prebuild` instead of being
committed, and EAS Build or Xcode turns it into an `.ipa`.

| You want | Use | Needs |
| --- | --- | --- |
| Try it in the iOS Simulator | `npx expo run:ios` | A Mac with Xcode 26+ |
| Run it on your iPhone during development | `npx expo run:ios --device` or an EAS *development* build | A Mac, or an Apple ID plus EAS |
| A signed `.ipa` for your own registered devices | `eas build -p ios --profile preview` | Apple Developer Program ($99/yr) |
| A signed `.ipa` for TestFlight / App Store | `eas build -p ios --profile production` then `eas submit` | Apple Developer Program |
| **Free:** install on your own iPhone | GitHub Actions `.ipa` + Sideloadly / AltStore (section 0) | A free Apple ID |

> An iPhone only installs apps signed by Apple's chain, so the CI `.ipa` is unsigned
> and the sideloading tool signs it with your free Apple ID (see section 0).

## 0. The 100% free way to get Lyrix on your iPhone

Nothing here costs money. You need a free Apple ID, plus a Windows PC or a Mac.

1. **Get the `.ipa` (built for free by GitHub Actions):** download **`Lyrix-unsigned.ipa`**
   from the **[latest release](https://github.com/muzikadritri/Lyrix/releases/latest)** ([direct link](https://github.com/muzikadritri/Lyrix/releases/latest/download/Lyrix-unsigned.ipa)).
   Builds of every commit are also under **Actions → iOS build →** a green run
   **→ Artifacts → `Lyrix-unsigned-ipa`** (unzip it; that needs a GitHub login), and
   you can run the workflow yourself with **Run workflow**. Actions minutes are free
   for public repositories.
2. **Install it with a free sideloading tool** that signs the app with your free Apple ID:
   - [**Sideloadly**](https://sideloadly.io) (Windows/macOS): connect the iPhone by USB,
     drag the `.ipa` in, enter your Apple ID and click Start.
   - or [**AltStore**](https://altstore.io) (Windows/macOS): install AltServer on the PC
     and AltStore on the phone, then open the `.ipa` from AltStore → My Apps → +.
3. On the iPhone: **Settings → General → VPN & Device Management →** trust your Apple ID.
   On iOS 16 and later, also turn on **Settings → Privacy & Security → Developer Mode**.

Apps signed with a free Apple ID run for **7 days**. Re-sign them in Sideloadly,
or let AltStore refresh them automatically over Wi-Fi.
**Have a Mac?** `npx expo run:ios --device` with a free Apple ID in Xcode does the same
without the extra tools.

> The only paid part of the Apple ecosystem is the **Apple Developer Program
> ($99/year)**. You need it only to publish on the **App Store / TestFlight** or to
> make builds that last longer than 7 days. Using Lyrix yourself never requires it.
> The music search, charts and lyrics APIs are free and need no keys, and sync runs
> free on your own PC ([SYNC-SERVER.md](SYNC-SERVER.md)).

## 1. Prerequisites

```bash
# repository root
npm install                      # installs every workspace, incl. apps/mobile
npm install -g eas-cli           # EAS command line
```

## 2. Run in development

```bash
cd apps/mobile
npx expo start                   # Metro dev server, press "i" for the iOS Simulator
# or build the native app locally (Mac + Xcode):
npx expo run:ios
```

The web preview (`npx expo start --web`) is only for quick layout checks. Liquid
Glass, SF Symbols and haptics are native-only and fall back gracefully there.

## 3. Generate the Xcode project (optional)

```bash
cd apps/mobile
npx expo prebuild --platform ios --clean
open ios/Lyrix.xcworkspace       # Xcode → Signing & Capabilities → choose your team → Product → Archive
```

`ios/` is git-ignored. Change native settings in `app.json` and re-run prebuild.

## 4. Signed builds with EAS (App Store route)

One-time setup:

```bash
cd apps/mobile
eas login
eas init                         # creates the Expo project, writes extra.eas.projectId + owner into app.json
```

Build:

```bash
# Internal distribution to registered devices (ad hoc). Register devices first:
eas device:create
eas build --platform ios --profile preview

# App Store / TestFlight build (version is auto-incremented remotely):
eas build --platform ios --profile production
```

EAS asks for your Apple ID on the first build and can create and store the
distribution certificate and provisioning profile for you. When the build
finishes, download the `.ipa` from the build page or scan its QR code to
install it (preview profile).

Simulator build (`.app` in a `.tar.gz`, no Apple account needed):
`eas build -p ios --profile simulator`.

### Building in GitHub Actions

`.github/workflows/ios.yml` runs on every push that touches the mobile app:

1. `expo prebuild` and CocoaPods
2. a **Release build for the iOS Simulator**, installed, launched and screenshotted on a simulator
3. an **unsigned device build** packaged as `Lyrix-unsigned.ipa` (uploaded as an artifact)

To produce **signed** builds from CI, add an `EXPO_TOKEN` repository secret (from
expo.dev → Account settings → Access tokens). Then open **Actions → iOS build →
Run workflow** and enter `production`. Credentials must already exist on EAS:
run one interactive `eas build` or `eas credentials` first.

## 5. Submit to the App Store

```bash
eas submit --platform ios --profile production --latest
```

Fill in `submit.production.ios` in `eas.json` (`ascAppId`, `appleTeamId`), or let
EAS prompt you. The build then appears in App Store Connect → TestFlight.

### App Store checklist

| Item | Status |
| --- | --- |
| Bundle identifier `app.lyrix.mobile` | Set in `app.json`. Change it to one you own before your first build |
| App icon 1024×1024, no alpha | `assets/icon.png` (generated, opaque) |
| Launch screen | `expo-splash-screen` (light and dark) |
| Export compliance | `ITSAppUsesNonExemptEncryption = false` (HTTPS only) |
| In-app account deletion (Guideline 5.1.1(v)) | Settings → Account → Delete account |
| iPhone-only | `supportsTablet: false` |
| Background audio (previews / imported files) | `UIBackgroundModes: [audio]` |
| Privacy "nutrition label" | Declare **Email address** and **Name** (linked to the user, used for app functionality, no tracking) when the sync account is used |
| Privacy policy and support URLs | **You must host these** and enter them in App Store Connect |
| Screenshots | 6.9" (1320×2868) and 6.5" sets. Capture them from the simulator |

### Content licensing (read before submitting)

Lyrix shows lyrics from **LRCLIB**, a community-maintained database, and 30-second
previews and artwork from Apple's iTunes Search API.

- **Lyrics are copyrighted works.** App Review may reject a lyrics app under
  Guideline 5.2 (Intellectual Property) unless you can show you are licensed to
  display them. For a commercial App Store release, plan to license lyrics
  (e.g. LyricFind or Musixmatch) and swap in that provider. The provider is isolated
  in `packages/shared/src/music.ts` (`MusicApi.lyrics`).
- **Apple's previews and artwork** may be used to promote the music. Keep the
  link to Apple Music that each track carries (`storeUrl`).

## 6. Configuration reference

| Setting | Where |
| --- | --- |
| Display name, version, build number | `app.json` → `expo.name`, `expo.version`, `expo.ios.buildNumber` (EAS auto-increments remotely) |
| Bundle id | `app.json` → `expo.ios.bundleIdentifier` |
| Default sync server | env `EXPO_PUBLIC_LYRIX_SYNC_URL` (e.g. in `eas.json` → `build.production.env`) |
| Icons / splash | `npm run brand:render` from the repo root regenerates them from `assets/brand/*.svg` |
