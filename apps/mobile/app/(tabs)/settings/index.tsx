import { formatRelative, initials, MUSIC_SERVICES, musicServices, pendingChangeCount } from '@lyrix/shared';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as DocumentPicker from 'expo-document-picker';
import { router, Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { confirmAction, promptText, showActionSheet } from '../../../src/components/ActionSheet';
import { GroupedSection, Row, Stepper, SwitchRow } from '../../../src/components/Grouped';
import { Icon } from '../../../src/components/Icon';
import { SegmentedControl } from '../../../src/components/SegmentedControl';
import { Text } from '../../../src/components/Text';
import { showToast } from '../../../src/components/Toast';
import { core } from '../../../src/core';
import { useContentBottomInset, useLibrary, useSession, useSettings, useSyncStatus } from '../../../src/hooks';
import { haptics } from '../../../src/lib/haptics';
import { player } from '../../../src/player/controller';
import { palette, useAppTheme } from '../../../src/theme';

const STOREFRONTS: { code: string; name: string }[] = [
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'SE', name: 'Sweden' },
  { code: 'BR', name: 'Brazil' },
  { code: 'MX', name: 'Mexico' },
  { code: 'JP', name: 'Japan' },
  { code: 'IN', name: 'India' },
];

function formatOffset(ms: number): string {
  if (ms === 0) return '0.0s';
  return `${ms > 0 ? '+' : '−'}${(Math.abs(ms) / 1000).toFixed(1)}s`;
}

/** Google's page for turning on the YouTube Data API v3 (the first step of getting a free key). */
const YOUTUBE_API_CONSOLE = 'https://console.cloud.google.com/apis/library/youtube.googleapis.com';

type KeyCheck = { state: 'idle' } | { state: 'testing' } | { state: 'done'; ok: boolean; message: string };

function maskKey(key: string): string {
  return key.length > 8 ? `••••${key.slice(-4)}` : 'Set';
}

/** Full songs (YouTube key) and "Open in" preferences. */
function FullSongsSettings() {
  const settings = useSettings();
  const [check, setCheck] = useState<KeyCheck>({ state: 'idle' });
  const hasKey = settings.youtubeApiKey.trim().length > 0;
  const builtIn = core.builtInYouTubeKey.length > 0;

  const test = async (key: string) => {
    setCheck({ state: 'testing' });
    const result = await core.testYouTubeKey(key);
    setCheck({ state: 'done', ...result });
    if (result.ok) haptics.success();
    else haptics.error();
    return result;
  };

  const editKey = () =>
    promptText({
      title: 'YouTube API Key',
      message: 'Paste your free key from the Google Cloud console (APIs & Services → Credentials). It stays on this phone.',
      defaultValue: settings.youtubeApiKey,
      confirmLabel: 'Save',
      onSubmit: (value) => {
        const key = value.trim();
        core.updateSettings({ youtubeApiKey: key, fullSongs: true });
        void test(key).then((r) => showToast(r.ok ? 'Key works — full songs are on' : r.message, r.ok ? 'check' : 'info'));
      },
    });

  const keySubtitle =
    check.state === 'testing'
      ? 'Testing…'
      : check.state === 'done'
        ? check.message
        : hasKey
          ? 'Saved on this phone only'
          : builtIn
            ? 'Optional · your own daily quota'
            : 'Free from Google · no credit card';

  return (
    <>
      <GroupedSection
        title="Full Songs"
        footer={
          builtIn
            ? 'Plays the whole song in YouTube’s official player, with the lyrics in sync. It works out of the box with Lyrix’s built-in key, which everyone shares. Your own free key gives you about 100 new songs a day for yourself; songs you’ve played before don’t count.'
            : 'Plays the whole song in YouTube’s official player, with the lyrics in sync. A free key covers about 100 new songs a day; songs you’ve played before don’t count. Without a key, paste a YouTube link from a song’s ⋯ menu.'
        }
      >
        <SwitchRow
          icon="play"
          iconColor="#FF0033"
          title="Play Full Songs"
          subtitle="From YouTube, with synced lyrics"
          value={settings.fullSongs}
          onValueChange={(fullSongs) => core.updateSettings({ fullSongs })}
          testID="full-songs-switch"
        />
        <Row
          icon="server"
          iconColor="#FF9F0A"
          title="YouTube API Key"
          subtitle={keySubtitle}
          value={hasKey ? maskKey(settings.youtubeApiKey) : builtIn ? 'Built-in' : 'Not set'}
          chevron
          onPress={editKey}
          testID="youtube-key"
        />
        {hasKey ? (
          <Row
            icon="check"
            iconColor="#34C759"
            title="Test Key"
            onPress={check.state === 'testing' ? undefined : () => void test(settings.youtubeApiKey)}
            testID="youtube-key-test"
          />
        ) : (
          <Row
            icon="globe"
            iconColor={palette.signal.info}
            title="Get a Free Key"
            subtitle="Enable “YouTube Data API v3”, then create an API key"
            chevron
            onPress={() => void WebBrowser.openBrowserAsync(YOUTUBE_API_CONSOLE).catch(() => undefined)}
          />
        )}
        {hasKey ? (
          <Row
            icon="trash"
            title="Remove Key"
            destructive
            onPress={() =>
              confirmAction({
                title: 'Remove the YouTube key?',
                message: builtIn
                  ? 'Lyrix uses its built-in key again, shared with everyone.'
                  : 'Songs play as previews and sing-along again. Pasted YouTube links keep working.',
                confirmLabel: 'Remove',
                destructive: true,
                onConfirm: () => {
                  core.updateSettings({ youtubeApiKey: '' });
                  setCheck({ state: 'idle' });
                },
              })
            }
          />
        ) : null}
      </GroupedSection>

      <GroupedSection title="Other Apps" footer="“Open in” starts the song in that app when it’s installed, or on its website.">
        <Row
          icon="share"
          iconColor="#1ED760"
          title="Open Songs In"
          value={musicServices[settings.openIn].name}
          chevron
          onPress={() =>
            showActionSheet({
              title: 'Open Songs In',
              actions: MUSIC_SERVICES.map((service) => ({
                label: musicServices[service].name,
                selected: service === settings.openIn,
                onPress: () => core.updateSettings({ openIn: service }),
              })),
            })
          }
          testID="open-in"
        />
      </GroupedSection>
    </>
  );
}

function AccountCard() {
  const session = useSession();
  const status = useSyncStatus();
  const pending = useLibrary(pendingChangeCount);
  const { colors } = useAppTheme();
  if (!session) {
    return (
      <GroupedSection footer="Your favorites and playlists sync with Lyrix for Windows through a free sync server you can host on your own PC.">
        <Row
          icon="personAdd"
          title="Sign in or create an account"
          subtitle="Sync favorites and playlists"
          chevron
          onPress={() => router.push('/account')}
          testID="settings-account"
        />
      </GroupedSection>
    );
  }
  const statusText =
    status.state === 'syncing'
      ? 'Syncing…'
      : status.state === 'error'
        ? status.offline
          ? 'Offline — changes will sync later'
          : status.message
        : `Synced ${formatRelative(status.state === 'idle' ? status.lastSyncedAt : null)}`;
  return (
    <GroupedSection>
      <Row
        title={session.user.displayName}
        subtitle={session.user.email}
        chevron
        onPress={() => router.push('/account')}
        testID="settings-account"
        leading={
          <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
            <Text variant="callout" weight="700" tone="onAccent">
              {initials(session.user.displayName)}
            </Text>
          </View>
        }
      />
      <Row
        icon={status.state === 'error' ? 'cloudError' : 'cloudOk'}
        iconColor={status.state === 'error' ? colors.warning : palette.signal.info}
        title="Sync Now"
        subtitle={pending > 0 && status.state !== 'syncing' ? `${statusText} · ${pending} pending` : statusText}
        onPress={() => {
          haptics.tap();
          void core.syncNow();
        }}
      />
    </GroupedSection>
  );
}

export default function SettingsScreen() {
  const settings = useSettings();
  const bottomInset = useContentBottomInset();
  const recents = useLibrary((s) => s.recents.length);
  const storefront = STOREFRONTS.find((s) => s.code === settings.country.toUpperCase());
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '1.0.0';
  const build =
    Application.nativeBuildVersion ??
    (Platform.OS === 'android' ? String(Constants.expoConfig?.android?.versionCode ?? 1) : Constants.expoConfig?.ios?.buildNumber) ??
    '1';

  const importAudio = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      await player.openLocalFile({ uri: asset.uri, name: asset.name, size: asset.size });
      router.push('/player');
    } catch {
      haptics.error();
      showToast('That file couldn’t be opened', 'info');
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Settings' }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: bottomInset }}
        testID="settings-scroll"
      >
        <AccountCard />

        <GroupedSection title="Appearance">
          <View style={styles.segmentRow}>
            <SegmentedControl
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              value={settings.theme}
              onChange={(theme) => core.updateSettings({ theme })}
            />
          </View>
        </GroupedSection>

        <GroupedSection title="Lyrics" footer="Sync offset shifts every song’s lyrics. Use it if your speakers or Bluetooth headphones add delay.">
          <View style={styles.segmentRow}>
            <Text variant="subhead" tone="secondary" style={styles.segmentLabel}>
              Text Size
            </Text>
            <SegmentedControl
              options={[
                { value: 'small', label: 'Small' },
                { value: 'medium', label: 'Medium' },
                { value: 'large', label: 'Large' },
              ]}
              value={settings.lyricSize}
              onChange={(lyricSize) => core.updateSettings({ lyricSize })}
            />
          </View>
          <SwitchRow
            icon="list"
            iconColor="#5E5CE6"
            title="Follow Along"
            subtitle="Keep the current line centered"
            value={settings.autoScroll}
            onValueChange={(autoScroll) => core.updateSettings({ autoScroll })}
          />
          <SwitchRow
            icon="mic"
            iconColor="#FF375F"
            title="Karaoke Fill"
            subtitle="Sweep color across the line being sung"
            value={settings.karaokeFill}
            onValueChange={(karaokeFill) => core.updateSettings({ karaokeFill })}
          />
          <Row
            icon="timer"
            iconColor="#FF9F0A"
            title="Sync Offset"
            accessory={
              <Stepper
                label={formatOffset(settings.lyricOffsetMs)}
                onDecrement={() => core.updateSettings({ lyricOffsetMs: Math.max(-5000, settings.lyricOffsetMs - 100) })}
                onIncrement={() => core.updateSettings({ lyricOffsetMs: Math.min(5000, settings.lyricOffsetMs + 100) })}
              />
            }
          />
        </GroupedSection>

        <GroupedSection title="Listening">
          {Platform.OS === 'ios' || Platform.OS === 'android' ? (
            <SwitchRow
              icon="tap"
              iconColor="#30B0C7"
              title="Haptics"
              value={settings.haptics}
              onValueChange={(h) => core.updateSettings({ haptics: h })}
            />
          ) : null}
          <Row
            icon="importFile"
            iconColor="#34C759"
            title="Play an Audio File"
            subtitle="Lyrics follow the real audio"
            chevron
            onPress={() => void importAudio()}
            testID="import-audio"
          />
          <Row
            icon="globe"
            iconColor={palette.signal.info}
            title="Store Region"
            value={storefront?.name ?? settings.country}
            chevron
            onPress={() =>
              showActionSheet({
                title: 'Store Region',
                message: 'Used for charts and search results.',
                actions: STOREFRONTS.map((s) => ({
                  label: s.name,
                  selected: s.code === settings.country,
                  onPress: () => core.updateSettings({ country: s.code }),
                })),
              })
            }
          />
        </GroupedSection>

        <FullSongsSettings />

        <GroupedSection title="Library">
          <Row
            icon="history"
            iconColor="#8E8E93"
            title="Clear Recently Viewed"
            value={recents ? String(recents) : undefined}
            onPress={
              recents
                ? () =>
                    confirmAction({
                      title: 'Clear recently viewed songs?',
                      confirmLabel: 'Clear',
                      destructive: true,
                      onConfirm: () => {
                        core.clearRecents();
                        showToast('Cleared', 'check');
                      },
                    })
                : undefined
            }
          />
          <Row
            icon="refresh"
            iconColor="#8E8E93"
            title="Reset Settings"
            onPress={() =>
              confirmAction({
                title: 'Reset all settings?',
                message: 'Your library and account are not affected.',
                confirmLabel: 'Reset',
                destructive: true,
                onConfirm: () => core.resetSettings(),
              })
            }
          />
        </GroupedSection>

        <View style={styles.about}>
          <View style={styles.aboutMark}>
            <Icon name="quote" size={18} color={palette.ember[500]} weight="bold" />
          </View>
          <Text variant="headline">Lyrix</Text>
          <Text variant="footnote" tone="secondary">
            Version {version} ({build})
          </Text>
          <Text variant="caption" tone="tertiary" align="center" style={styles.aboutText}>
            Every word, right on time. Also on Windows.{'\n'}Charts & previews: Apple Music · Lyrics: LRCLIB · Full songs: YouTube
          </Text>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  segmentRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  segmentLabel: {},
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  about: { alignItems: 'center', marginTop: 32, gap: 2 },
  aboutMark: { marginBottom: 6 },
  aboutText: { marginTop: 8, marginHorizontal: 40 },
});
