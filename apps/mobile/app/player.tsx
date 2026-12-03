import { gradientFor, immersive, isFavorite, plainFromSynced, toLrc, youtubeWatchUrl, type Lyrics, type Track } from '@lyrix/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Artwork } from '../src/components/Artwork';
import { Button } from '../src/components/Button';
import { EmptyState } from '../src/components/EmptyState';
import { Glass } from '../src/components/Glass';
import { Icon, type IconName } from '../src/components/Icon';
import { PressableScale } from '../src/components/PressableScale';
import { showActionSheet } from '../src/components/ActionSheet';
import { useLibrary, usePlaybackPosition, usePlayer, useSettings } from '../src/hooks';
import { addToPlaylist, askYouTubeLink, copyText, openInActions, shareTrack, toggleFavorite } from '../src/lib/actions';
import { haptics } from '../src/lib/haptics';
import { material } from '../src/lib/platform';
import { player, type FullSongState } from '../src/player/controller';
import { LyricsView } from '../src/player/LyricsView';
import { Scrubber } from '../src/player/Scrubber';
import { MIN_PLAYER_SIZE, YouTubePlayer } from '../src/player/YouTubePlayer';
import { core } from '../src/core';
import { motion } from '@lyrix/shared';

/** Ripples over the dark, artwork-tinted player (Material only; undefined elsewhere). */
const LIGHT_RIPPLE = material ? { color: 'rgba(255,255,255,0.24)', foreground: true } : undefined;
const iconRipple = (radius: number) => (material ? { color: 'rgba(255,255,255,0.24)', borderless: true, radius } : undefined);

function RoundButton({
  icon,
  label,
  onPress,
  size = 38,
  iconSize = 17,
  active,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  iconSize?: number;
  active?: boolean;
  testID?: string;
}) {
  if (material) {
    // Tonal icon button: the ripple sits inside the round surface so it is clipped to it.
    return (
      <Glass radius={size / 2} tone="dark" variant="clear" style={{ width: size + 4, height: size + 4 }}>
        <Pressable
          onPress={onPress}
          hitSlop={6}
          android_ripple={LIGHT_RIPPLE}
          style={styles.fillCenter}
          accessibilityRole="button"
          accessibilityLabel={label}
          testID={testID}
        >
          <Icon name={icon} size={iconSize + 5} color={active ? '#FF7656' : '#FFFFFF'} />
        </Pressable>
      </Glass>
    );
  }
  return (
    <PressableScale onPress={onPress} scaleTo={0.9} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <Glass radius={size / 2} tone="dark" variant="clear" interactive style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={iconSize} color={active ? '#FF7656' : '#FFFFFF'} weight="semibold" />
      </Glass>
    </PressableScale>
  );
}

function Background({ track }: { track: Track }) {
  const [a, b] = gradientFor(`${track.album ?? track.title}${track.artist}`);
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents="none">
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {track.artworkUrl ? (
        <Image
          source={{ uri: track.artworkUrl }}
          style={[StyleSheet.absoluteFill, styles.bgImage]}
          contentFit="cover"
          blurRadius={Platform.OS === 'web' ? 40 : 70}
          transition={400}
        />
      ) : null}
      <LinearGradient
        colors={['rgba(8,8,11,0.28)', immersive.scrim, 'rgba(8,8,11,0.78)']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

function PlayButton({ playing, onPress }: { playing: boolean; onPress: () => void }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withSpring(playing ? 1 : 0.94, motion.spring.snappy);
  }, [playing, pulse]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  if (material) {
    return (
      <Animated.View style={[styles.play, styles.playMaterial, style]}>
        <Pressable
          onPress={onPress}
          android_ripple={{ color: 'rgba(14,13,18,0.16)', foreground: true }}
          style={styles.fillCenter}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          testID="play-button"
        >
          <Icon name={playing ? 'pause' : 'play'} size={34} color="#0E0D12" />
        </Pressable>
      </Animated.View>
    );
  }
  return (
    <PressableScale onPress={onPress} scaleTo={0.9} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'} testID="play-button">
      <Animated.View style={[styles.play, style]}>
        <Icon name={playing ? 'pause' : 'play'} size={30} color="#0E0D12" />
      </Animated.View>
    </PressableScale>
  );
}

function PreviewPill({ track }: { track: Track }) {
  const preview = usePlayer((s) => s.preview);
  const mine = preview.trackId === track.id;
  const playing = mine && preview.playing;
  const loading = mine && preview.loading;
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!playing) {
      setProgress(0);
      return;
    }
    const id = setInterval(() => setProgress(player.previewProgress()), 250);
    return () => clearInterval(id);
  }, [playing]);
  if (!track.previewUrl) return <View />;
  if (material) {
    return (
      <Glass radius={16} tone="dark" variant="clear">
        <Pressable
          onPress={() => {
            haptics.tap();
            void player.togglePreview(track);
          }}
          android_ripple={LIGHT_RIPPLE}
          style={styles.previewPill}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Stop preview' : 'Play a 30 second preview'}
          testID="preview-button"
        >
          <Icon name={playing ? 'pause' : 'speaker'} size={16} color="#FFFFFF" />
          <Text style={styles.smallLabel}>{loading ? 'Loading…' : playing ? `Preview ${Math.round(progress * 30)}s` : 'Preview'}</Text>
          {playing ? <View style={[styles.previewBar, { width: `${progress * 100}%` }]} /> : null}
        </Pressable>
      </Glass>
    );
  }
  return (
    <Pressable
      onPress={() => {
        haptics.tap();
        void player.togglePreview(track);
      }}
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Stop preview' : 'Play a 30 second preview'}
      testID="preview-button"
    >
      <Glass radius={16} tone="dark" variant="clear" interactive style={styles.previewPill}>
        <Icon name={playing ? 'pause' : 'speaker'} size={13} color="#FFFFFF" />
        <Text style={styles.smallLabel}>{loading ? 'Loading…' : playing ? `Preview ${Math.round(progress * 30)}s` : 'Preview'}</Text>
        {playing ? <View style={[styles.previewBar, { width: `${progress * 100}%` }]} /> : null}
      </Glass>
    </Pressable>
  );
}

function OffsetControl() {
  const session = usePlayer((s) => s.sessionOffsetMs);
  const label = `${session > 0 ? '+' : session < 0 ? '−' : '±'}${(Math.abs(session) / 1000).toFixed(2).replace(/0$/, '')}s`;
  return (
    <Glass radius={16} tone="dark" variant="clear" style={styles.offset}>
      <Pressable
        onPress={() => {
          haptics.selection();
          player.nudgeOffset(-250);
        }}
        hitSlop={6}
        android_ripple={iconRipple(16)}
        style={styles.offsetBtn}
        accessibilityRole="button"
        accessibilityLabel="Show lyrics earlier"
      >
        <Icon name="minus" size={material ? 18 : 13} color="#FFFFFF" weight="semibold" />
      </Pressable>
      <Pressable onLongPress={() => player.resetOffset()} accessibilityLabel={`Lyric offset ${label}. Long press to reset.`}>
        <Text style={[styles.smallLabel, styles.offsetLabel]}>Sync {label}</Text>
      </Pressable>
      <Pressable
        onPress={() => {
          haptics.selection();
          player.nudgeOffset(250);
        }}
        hitSlop={6}
        android_ripple={iconRipple(16)}
        style={styles.offsetBtn}
        accessibilityRole="button"
        accessibilityLabel="Show lyrics later"
      >
        <Icon name="plus" size={material ? 18 : 13} color="#FFFFFF" weight="semibold" />
      </Pressable>
    </Glass>
  );
}

function Transport({ track }: { track: Track }) {
  const playing = usePlayer((s) => s.playing);
  const durationMs = usePlayer((s) => s.durationMs);
  const mode = usePlayer((s) => s.mode);
  const position = usePlaybackPosition(playing, 200);
  const fresh = !playing && position < 50 && mode === 'singalong';
  return (
    <Glass radius={30} tone="dark" style={styles.transport}>
      {fresh ? (
        <Text style={styles.hint}>Press play as the song starts — tap any line to jump right to it.</Text>
      ) : null}
      <Scrubber positionMs={position} durationMs={durationMs} onSeek={(ms) => player.seek(ms)} />
      <View style={styles.controls}>
        <Pressable
          onPress={() => {
            haptics.tap();
            player.skip(-5000);
          }}
          hitSlop={10}
          android_ripple={iconRipple(26)}
          accessibilityRole="button"
          accessibilityLabel="Back 5 seconds"
          style={styles.skip}
        >
          <Icon name="back5" size={27} color="#FFFFFF" />
        </Pressable>
        <PlayButton
          playing={playing}
          onPress={() => {
            haptics.press();
            player.toggle();
          }}
        />
        <Pressable
          onPress={() => {
            haptics.tap();
            player.skip(5000);
          }}
          hitSlop={10}
          android_ripple={iconRipple(26)}
          accessibilityRole="button"
          accessibilityLabel="Forward 5 seconds"
          style={styles.skip}
        >
          <Icon name="forward5" size={27} color="#FFFFFF" />
        </Pressable>
      </View>
      <View style={styles.footerRow}>
        {mode === 'local' ? (
          <Glass radius={16} tone="dark" variant="clear" style={styles.previewPill}>
            <Icon name="importFile" size={material ? 16 : 13} color="#FFFFFF" />
            <Text style={styles.smallLabel}>From Files</Text>
          </Glass>
        ) : mode === 'youtube' ? (
          <Glass radius={16} tone="dark" variant="clear" style={styles.previewPill}>
            <View style={styles.ytDot} />
            <Text style={styles.smallLabel} testID="full-song-badge">Full song · YouTube</Text>
          </Glass>
        ) : (
          <PreviewPill track={track} />
        )}
        <OffsetControl />
      </View>
    </Glass>
  );
}

/** One line under the song title: searching for / couldn't find / couldn't play the full song. */
function FullSongStatus({ state }: { state: FullSongState }) {
  if (state.status !== 'searching' && state.status !== 'none' && state.status !== 'error') return null;
  const text =
    state.status === 'searching'
      ? 'Finding the full song on YouTube…'
      : state.status === 'none'
        ? 'No full song on YouTube — sing along, or paste a link from ⋯'
        : state.message;
  return (
    <Animated.View entering={FadeIn.duration(200)} style={styles.statusLine} testID="full-song-status">
      <Icon name={state.status === 'searching' ? 'search' : 'info'} size={material ? 16 : 13} color="rgba(255,255,255,0.72)" />
      <Text style={styles.statusText} numberOfLines={2}>
        {text}
      </Text>
    </Animated.View>
  );
}

function LoadingLines() {
  return (
    <View style={styles.loadingLines}>
      {[78, 62, 88, 54, 70].map((w, i) => (
        <Animated.View key={i} entering={FadeIn.delay(i * 60)} style={[styles.loadingLine, { width: `${w}%` }]} />
      ))}
    </View>
  );
}

function lyricsText(lyrics: Lyrics): string {
  return lyrics.plain ?? (lyrics.synced ? plainFromSynced(lyrics.synced) : '');
}

export default function PlayerScreen() {
  const track = usePlayer((s) => s.track);
  const lyricsState = usePlayer((s) => s.lyrics);
  const playing = usePlayer((s) => s.playing);
  const durationMs = usePlayer((s) => s.durationMs);
  const mode = usePlayer((s) => s.mode);
  const fullSong = usePlayer((s) => s.fullSong);
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const videoWidth = Math.max(MIN_PLAYER_SIZE, screenWidth - 36);
  const videoHeight = Math.max(MIN_PLAYER_SIZE, Math.round((videoWidth * 9) / 16));
  const fav = useLibrary((s) => (track ? isFavorite(s, track.id) : false));
  const globalOffset = settings.lyricOffsetMs;

  const getTime = useCallback(() => player.lyricTime(globalOffset), [globalOffset]);
  const lyrics = lyricsState.status === 'ready' ? lyricsState.lyrics : null;
  const synced = lyrics?.synced ?? null;

  const onSeekLine = useCallback(
    (index: number) => {
      const line = synced?.[index];
      if (!line) return;
      player.seekToLyric(line.time, globalOffset);
      if (!player.snapshot.playing) player.play();
    },
    [synced, globalOffset],
  );

  const top = Platform.OS === 'ios' ? 10 : insets.top + 10;

  if (!track) {
    return (
      <View style={[styles.root, styles.center]}>
        <StatusBar style="light" />
        <NavigationBar style="light" />
        <EmptyState
          tone="immersive"
          icon="quote"
          title="Nothing playing"
          message="Open any song to see its lyrics here."
          action={<Button title="Close" variant="secondary" onPress={() => router.back()} />}
        />
      </View>
    );
  }

  const fullSongActions = () => {
    if (track.source === 'local' || track.source === 'external') return [];
    if (fullSong.status === 'ready' && mode === 'youtube') {
      const videoId = fullSong.videoId;
      return [
        ...(core.youtube.hasKey ? [{ label: 'Find Another Video', onPress: () => void player.findAnotherVideo() }] : []),
        { label: 'Use a YouTube Link…', onPress: askYouTubeLink },
        { label: 'Watch on YouTube', onPress: () => void Linking.openURL(youtubeWatchUrl(videoId)).catch(() => undefined) },
        { label: 'Sing Along Instead', onPress: () => player.singAlongInstead() },
      ];
    }
    return [
      ...(core.youtube.hasKey || core.youtubeMatchFor(track.id)?.videoId ? [{ label: 'Play Full Song', onPress: () => player.playFullSong() }] : []),
      { label: 'Use a YouTube Link…', onPress: askYouTubeLink },
    ];
  };

  const more = () =>
    showActionSheet({
      title: track.title,
      message: track.artist,
      actions: [
        { label: 'Add to Playlist…', onPress: () => addToPlaylist(track) },
        ...(lyrics && (lyrics.plain || lyrics.synced)
          ? [
              { label: 'Copy Lyrics', onPress: () => void copyText(lyricsText(lyrics), 'Lyrics copied') },
              ...(lyrics.synced ? [{ label: 'Copy Synced Lyrics (LRC)', onPress: () => void copyText(toLrc(lyrics.synced!), 'LRC copied') }] : []),
            ]
          : []),
        ...fullSongActions(),
        ...openInActions(track),
        {
          label: 'Share Song…',
          onPress: () => void shareTrack(track, lyrics ? lyricsText(lyrics).split('\n').filter(Boolean).slice(0, 2).join('\n') : undefined),
        },
        { label: 'Search Lyrics Again', onPress: () => void player.retryLyrics() },
        { label: 'Close Player', destructive: true, onPress: () => { player.close(); router.back(); } },
      ],
    });

  const video = mode === 'youtube' && fullSong.status === 'ready' ? fullSong : null;
  // The full song needs play/pause and seeking even when its lyrics aren't time-synced.
  const showTransport = synced !== null || video !== null;
  const transportHeight = showTransport ? 210 : track.previewUrl ? 70 : 0;

  return (
    <View style={styles.root} testID="player-screen">
      <StatusBar style="light" />
      <NavigationBar style="light" />
      <Background track={track} />

      <View style={[styles.topBar, { paddingTop: top }]}>
        {material ? null : <View style={styles.grabber} />}
        <View style={styles.topRow}>
          <RoundButton icon="chevronDown" label="Close lyrics" onPress={() => router.back()} testID="player-close" />
          {video ? (
            // With the video on screen the title moves up here, leaving room for the lyrics.
            <View style={styles.topTitle}>
              <Text style={styles.topTitleText} numberOfLines={1}>
                {track.title}
              </Text>
              <Text style={styles.topArtistText} numberOfLines={1}>
                {track.artist}
              </Text>
            </View>
          ) : (
            <View style={styles.flex} />
          )}
          <RoundButton
            icon={fav ? 'heartFill' : 'heart'}
            label={fav ? 'Remove from Favorites' : 'Add to Favorites'}
            active={fav}
            onPress={() => toggleFavorite(track)}
            testID="favorite-button"
          />
          <RoundButton icon="more" label="More actions" onPress={more} testID="player-more" />
        </View>
        {video ? (
          // A plain View: Android draws nothing for a WebView whose parent runs an
          // entering (opacity) animation, so the player gets no fade-in.
          <View style={styles.videoBlock}>
            {/* YouTube's player: always visible while it plays (>= 200×200). */}
            <YouTubePlayer videoId={video.videoId} style={{ width: videoWidth, height: videoHeight }} />
          </View>
        ) : (
          <Animated.View entering={FadeIn.duration(260)} style={styles.header}>
            <Artwork track={track} size={60} radius={12} shadow />
            <View style={styles.flex}>
              <Text style={styles.title} numberOfLines={2}>
                {track.title}
              </Text>
              <Text style={styles.artist} numberOfLines={1}>
                {[track.artist, track.album].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </Animated.View>
        )}
        {video ? null : <FullSongStatus state={fullSong} />}
      </View>

      <View style={styles.flex}>
        {lyricsState.status === 'loading' || lyricsState.status === 'idle' ? (
          <LoadingLines />
        ) : lyricsState.status === 'error' ? (
          <EmptyState
            tone="immersive"
            icon="cloudOff"
            title="Couldn’t load lyrics"
            message={lyricsState.message}
            action={<Button title="Try Again" icon="refresh" variant="secondary" size="small" onPress={() => void player.retryLyrics()} />}
          />
        ) : synced ? (
          <LyricsView
            lines={synced}
            getTime={getTime}
            playing={playing}
            durationMs={durationMs}
            size={settings.lyricSize}
            autoScroll={settings.autoScroll}
            karaoke={settings.karaokeFill}
            onSeekLine={onSeekLine}
            bottomInset={transportHeight + insets.bottom}
          />
        ) : lyrics?.plain ? (
          <ScrollView contentContainerStyle={[styles.plain, { paddingBottom: transportHeight + insets.bottom + 40 }]} showsVerticalScrollIndicator={false}>
            <View style={styles.plainBadge}>
              <Icon name="quote" size={13} color="rgba(255,255,255,0.7)" />
              <Text style={styles.plainBadgeText}>These lyrics aren’t time-synced</Text>
            </View>
            <Text style={styles.plainText} selectable>
              {lyrics.plain}
            </Text>
          </ScrollView>
        ) : lyrics?.instrumental ? (
          <EmptyState tone="immersive" icon="waveform" title="Instrumental" message="No words here — just enjoy the music." />
        ) : (
          <EmptyState
            tone="immersive"
            icon="quote"
            title="No lyrics found"
            message="LRCLIB doesn’t have lyrics for this song yet."
            action={<Button title="Search Again" icon="refresh" variant="secondary" size="small" onPress={() => void player.retryLyrics()} />}
          />
        )}
      </View>

      {showTransport ? (
        <View style={[styles.transportWrap, { paddingBottom: insets.bottom + 10 }]} pointerEvents="box-none">
          <Transport track={track} />
        </View>
      ) : track.previewUrl ? (
        <View style={[styles.transportWrap, styles.previewOnly, { paddingBottom: insets.bottom + 14 }]}>
          <PreviewPill track={track} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08080B', overflow: 'hidden' },
  clip: { overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  bgImage: { transform: [{ scale: 1.35 }], opacity: 0.95 },
  topBar: { paddingHorizontal: 18 },
  fillCenter: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  playMaterial: { overflow: 'hidden', elevation: 6 },
  grabber: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)', marginBottom: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 16, marginBottom: 6 },
  title: { color: '#FFFFFF', fontSize: 20, lineHeight: 25, fontWeight: '700', letterSpacing: -0.3 },
  artist: { color: immersive.textSecondary, fontSize: 15, lineHeight: 20, marginTop: 2 },
  videoBlock: { marginTop: 14, marginBottom: 6 },
  topTitle: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  topTitleText: { color: '#FFFFFF', fontSize: 16, lineHeight: 21, fontWeight: '700', letterSpacing: -0.2 },
  topArtistText: { color: immersive.textSecondary, fontSize: 13, lineHeight: 17 },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 4, marginBottom: 2 },
  statusText: { flex: 1, color: 'rgba(255,255,255,0.72)', fontSize: 13, lineHeight: 18, fontWeight: '500' },
  ytDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF0033' },
  transportWrap: { position: 'absolute', left: 12, right: 12, bottom: 0 },
  previewOnly: { alignItems: 'center' },
  transport: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14 },
  hint: { color: 'rgba(255,255,255,0.72)', fontSize: 13, lineHeight: 18, textAlign: 'center', marginBottom: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 44, marginTop: 6 },
  skip: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  play: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  previewPill: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 32, paddingHorizontal: 13 },
  previewBar: { position: 'absolute', left: 0, bottom: 0, height: 2, backgroundColor: '#FF7656' },
  smallLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  offset: { flexDirection: 'row', alignItems: 'center', height: 32 },
  offsetBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  offsetLabel: { minWidth: 74, textAlign: 'center' },
  loadingLines: { paddingHorizontal: 24, paddingTop: 24, gap: 18 },
  loadingLine: { height: 26, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.12)' },
  plain: { paddingHorizontal: 24, paddingTop: 16 },
  plainBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 },
  plainBadgeText: { color: 'rgba(255,255,255,0.7)', fontSize: 13, fontWeight: '600' },
  plainText: { color: '#FFFFFF', fontSize: 22, lineHeight: 32, fontWeight: '700', letterSpacing: -0.3 },
});
