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
| An unsigned `.ipa` (to re-sign / sideload) | GitHub Actions → **iOS build** → artifact `Lyrix-unsigned-ipa` | Nothing (built on GitHub's macOS runner) |

> An iPhone only installs apps signed by Apple's chain, so no service can hand you
> an installable `.ipa` without an Apple account. The unsigned `.ipa` from CI shows
> that the native project compiles. Tools such as AltStore or Sideloadly can re-sign
> it with a free Apple ID (7-day validity).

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

## 4. Signed builds with EAS (recommended)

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
