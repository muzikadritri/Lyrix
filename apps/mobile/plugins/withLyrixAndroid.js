// Android-only config plugin for Lyrix, applied by `expo prebuild`. It touches
// nothing under ios/, so the iPhone project is generated exactly as before.
//
// 1. Ember as the native accent. AppCompat tints native widgets (text
//    selection handles, switches, dialogs) with colorAccent, which otherwise
//    falls back to Material teal. The light theme uses ember-600 and the dark
//    theme ember-500, the same values as the app's `accent` token.
// 2. Plain-HTTP sync on the local network. The sync server usually runs on a
//    PC at an address like http://192.168.1.20:8787, and Android blocks
//    cleartext HTTP by default. Every public API Lyrix calls is HTTPS anyway.
// 3. ABIs: arm64-v8a and armeabi-v7a for phones, x86_64 for emulators and
//    Chromebooks. 32-bit x86 is left out to keep the APK and the build smaller.
// 4. Optional release signing. If these Gradle properties are set (as
//    ORG_GRADLE_PROJECT_* environment variables in CI, or in
//    ~/.gradle/gradle.properties), `assembleRelease` signs with that keystore.
//    Otherwise release builds keep the template's debug keystore, so the APK
//    still installs.
//      LYRIX_UPLOAD_STORE_FILE      absolute path to the .jks / .keystore
//      LYRIX_UPLOAD_STORE_PASSWORD
//      LYRIX_UPLOAD_KEY_ALIAS
//      LYRIX_UPLOAD_KEY_PASSWORD
const {
  AndroidConfig,
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidManifest,
  withAndroidStyles,
  withAppBuildGradle,
  withGradleProperties,
} = require('expo/config-plugins');

const ACCENT_LIGHT = '#E8452A';
const ACCENT_DARK = '#FF5C3D';
const ARCHITECTURES = 'armeabi-v7a,arm64-v8a,x86_64';

function withAccentColor(config) {
  config = withAndroidColors(config, (c) => {
    c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: 'colorAccent', value: ACCENT_LIGHT });
    return c;
  });
  config = withAndroidColorsNight(config, (c) => {
    c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, { name: 'colorAccent', value: ACCENT_DARK });
    return c;
  });
  return withAndroidStyles(config, (c) => {
    const parent = AndroidConfig.Styles.getAppThemeGroup();
    for (const name of ['colorAccent', 'colorControlActivated']) {
      c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, { add: true, parent, name, value: '@color/colorAccent' });
    }
    return c;
  });
}

function withLocalNetworkHttp(config) {
  return withAndroidManifest(config, (c) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults).$['android:usesCleartextTraffic'] = 'true';
    return c;
  });
}

function withArchitectures(config) {
  return withGradleProperties(config, (c) => {
    const entry = c.modResults.find((p) => p.type === 'property' && p.key === 'reactNativeArchitectures');
    if (entry) entry.value = ARCHITECTURES;
    else c.modResults.push({ type: 'property', key: 'reactNativeArchitectures', value: ARCHITECTURES });
    return c;
  });
}

const SIGNING_MARKER = '// @lyrix/release-signing';
const SIGNING_BLOCK = `
${SIGNING_MARKER}: sign release builds with your own key when it is configured
// (see apps/mobile/plugins/withLyrixAndroid.js and docs/ANDROID.md).
def lyrixStoreFile = findProperty('LYRIX_UPLOAD_STORE_FILE')
if (lyrixStoreFile) {
    android.signingConfigs.create('lyrixRelease') {
        storeFile file(lyrixStoreFile)
        storePassword findProperty('LYRIX_UPLOAD_STORE_PASSWORD')
        keyAlias findProperty('LYRIX_UPLOAD_KEY_ALIAS')
        keyPassword findProperty('LYRIX_UPLOAD_KEY_PASSWORD')
    }
    android.buildTypes.release.signingConfig = android.signingConfigs.lyrixRelease
    logger.lifecycle("Lyrix: signing release builds with \${lyrixStoreFile}")
}
`;

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    if (c.modResults.language !== 'groovy') {
      throw new Error('withLyrixAndroid: expected a Groovy app/build.gradle');
    }
    if (!c.modResults.contents.includes(SIGNING_MARKER)) {
      c.modResults.contents += SIGNING_BLOCK;
    }
    return c;
  });
}

module.exports = function withLyrixAndroid(config) {
  config = withAccentColor(config);
  config = withLocalNetworkHttp(config);
  config = withArchitectures(config);
  return withReleaseSigning(config);
};
