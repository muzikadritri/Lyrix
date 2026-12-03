import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { CHROME_GAP, MATERIAL_MINI_PLAYER_HEIGHT, MINI_PLAYER_HEIGHT, usePlaybackPosition, usePlayer } from '../hooks';
import { haptics } from '../lib/haptics';
import { material } from '../lib/platform';
import { player } from '../player/controller';
import { useAppTheme } from '../theme';
import { Artwork } from './Artwork';
import { Glass } from './Glass';
import { Icon } from './Icon';
import { PressableScale, useRipple } from './PressableScale';
import { Text } from './Text';

/**
 * Keeps the current song one tap away: a floating glass capsule on iOS, a
 * raised card docked above the navigation bar in the Material design.
 */
export function MiniPlayer() {
  const track = usePlayer((s) => s.track);
  const playing = usePlayer((s) => s.playing);
  const previewPlaying = usePlayer((s) => s.preview.playing);
  const durationMs = usePlayer((s) => s.durationMs);
  const mode = usePlayer((s) => s.mode);
  const lyricsStatus = usePlayer((s) => s.lyrics.status);
  const position = usePlaybackPosition(playing, 500);
  const { colors } = useAppTheme();
  const iconRipple = useRipple({ borderless: true, radius: 22 });
  if (!track) return null;

  const progress = durationMs > 0 ? Math.min(1, position / durationMs) : 0;
  const status = previewPlaying
    ? 'Playing preview'
    : mode === 'local'
      ? 'From Files'
      : mode === 'youtube'
        ? playing
          ? `${track.artist} · Full song`
          : 'Full song · tap play to continue'
        : lyricsStatus === 'loading'
        ? 'Finding lyrics…'
        : track.artist;

  if (material) {
    return (
      <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(160)}>
        <PressableScale
          onPress={() => router.push('/player')}
          accessibilityRole="button"
          accessibilityLabel={`Now playing: ${track.title} by ${track.artist}. Opens lyrics.`}
          testID="mini-player"
          style={[styles.card, { backgroundColor: colors.raised }]}
        >
          <View style={styles.cardRow}>
            <Artwork track={track} size={46} radius={8} />
            <View style={styles.text}>
              <Text variant="callout" weight="600" numberOfLines={1}>
                {track.title}
              </Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {status}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                haptics.press();
                if (previewPlaying) player.stopPreview();
                else if (player.needsVideoScreen()) {
                  // YouTube's player only plays on screen: open the lyrics with the video.
                  player.play();
                  router.push('/player');
                } else player.toggle();
              }}
              android_ripple={iconRipple}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={playing || previewPlaying ? 'Pause' : 'Play'}
              testID="mini-player-toggle"
            >
              <Icon name={playing || previewPlaying ? 'pause' : 'play'} size={28} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.tap();
                player.close();
              }}
              android_ripple={iconRipple}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Close player"
            >
              <Icon name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>
          <View style={[styles.cardTrack, { backgroundColor: colors.accentContainer }]}>
            <View style={[styles.progressFill, { width: `${progress * 100}%`, backgroundColor: colors.accent }]} />
          </View>
        </PressableScale>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeInDown.springify().damping(20)} exiting={FadeOutDown.duration(160)} style={styles.wrap}>
      <PressableScale
        onPress={() => router.push('/player')}
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel={`Now playing: ${track.title} by ${track.artist}. Opens lyrics.`}
        testID="mini-player"
      >
        <Glass radius={MINI_PLAYER_HEIGHT / 2} interactive style={styles.capsule}>
          <View style={styles.row}>
            <Artwork track={track} size={40} radius={10} />
            <View style={styles.text}>
              <Text variant="callout" weight="600" numberOfLines={1}>
                {track.title}
              </Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {status}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                haptics.press();
                if (previewPlaying) player.stopPreview();
                else if (player.needsVideoScreen()) {
                  // YouTube's player only plays on screen: open the lyrics with the video.
                  player.play();
                  router.push('/player');
                } else player.toggle();
              }}
              hitSlop={8}
              style={styles.button}
              accessibilityRole="button"
              accessibilityLabel={playing || previewPlaying ? 'Pause' : 'Play'}
              testID="mini-player-toggle"
            >
              <Icon name={playing || previewPlaying ? 'pause' : 'play'} size={22} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={() => {
                haptics.tap();
                player.close();
              }}
              hitSlop={8}
              style={styles.button}
              accessibilityRole="button"
              accessibilityLabel="Close player"
            >
              <Icon name="close" size={15} color={colors.textSecondary} weight="semibold" />
            </Pressable>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
            <View style={[styles.progressFill, { width: `${progress * 100}%`, backgroundColor: colors.accent }]} />
          </View>
        </Glass>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: CHROME_GAP },
  capsule: {
    height: MINI_PLAYER_HEIGHT,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 9, paddingRight: 8, gap: 10 },
  text: { flex: 1 },
  button: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  progressTrack: { position: 'absolute', left: 26, right: 26, bottom: 4, height: 2, borderRadius: 1, overflow: 'hidden' },
  progressFill: { height: 2, borderRadius: 1 },
  card: { height: MATERIAL_MINI_PLAYER_HEIGHT, borderRadius: 16, overflow: 'hidden', elevation: 3 },
  cardRow: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 9, paddingRight: 4, gap: 12 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cardTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 },
});
