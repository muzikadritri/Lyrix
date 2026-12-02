import { formatTime, isFavorite, type Track } from '@lyrix/shared';
import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLibrary } from '../hooks';
import { useAppTheme } from '../theme';
import { Artwork } from './Artwork';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export interface TrackRowProps {
  track: Track;
  onPress: (track: Track) => void;
  onMore?: (track: Track) => void;
  /** Rank number shown before the artwork (charts). */
  rank?: number;
  /** Replace the trailing accessory (e.g. reorder buttons). */
  trailing?: ReactNode;
  active?: boolean;
  showSeparator?: boolean;
}

export const TrackRow = memo(function TrackRow({ track, onPress, onMore, rank, trailing, active, showSeparator = true }: TrackRowProps) {
  const { colors } = useAppTheme();
  const fav = useLibrary((s) => isFavorite(s, track.id));
  const subtitle = [track.artist, track.album].filter(Boolean).join(' · ');
  return (
    <PressableScale
      onPress={() => onPress(track)}
      scaleTo={0.985}
      dimTo={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${track.title} by ${track.artist}`}
      accessibilityHint="Opens lyrics"
      testID={`track-row-${track.id}`}
      style={styles.row}
    >
      {rank !== undefined && (
        <Text variant="callout" tone={rank <= 3 ? 'accent' : 'tertiary'} weight="700" style={styles.rank}>
          {rank}
        </Text>
      )}
      <Artwork track={track} size={52} radius={10} />
      <View style={[styles.body, showSeparator && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }]}>
        <View style={styles.text}>
          <Text variant="headline" weight="600" numberOfLines={1} style={active ? { color: colors.accent } : null}>
            {track.title}
          </Text>
          <View style={styles.subRow}>
            {track.explicit && (
              <View style={[styles.explicit, { backgroundColor: colors.textTertiary }]}>
                <Text variant="micro" style={{ color: colors.background }}>E</Text>
              </View>
            )}
            <Text variant="subhead" tone="secondary" numberOfLines={1} style={styles.flex}>
              {subtitle}
            </Text>
          </View>
        </View>
        {trailing ?? (
          <View style={styles.trailing}>
            {fav && <Icon name="heartFill" size={13} color={colors.accent} />}
            {track.durationMs ? (
              <Text variant="footnote" tone="tertiary" style={styles.duration}>
                {formatTime(track.durationMs)}
              </Text>
            ) : null}
            {onMore && (
              <Pressable
                onPress={() => onMore(track)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={`More actions for ${track.title}`}
                style={styles.more}
              >
                <Icon name="more" size={18} color={colors.textSecondary} />
              </Pressable>
            )}
          </View>
        )}
      </View>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, minHeight: 68 },
  rank: { width: 26, textAlign: 'center', marginRight: 8, fontVariant: ['tabular-nums'] },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', marginLeft: 14, paddingRight: 16, alignSelf: 'stretch' },
  text: { flex: 1, justifyContent: 'center', paddingVertical: 10 },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  explicit: { width: 14, height: 14, borderRadius: 3, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 8 },
  duration: { fontVariant: ['tabular-nums'] },
  more: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
});
