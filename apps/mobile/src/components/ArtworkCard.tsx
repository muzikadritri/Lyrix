import type { Track } from '@lyrix/shared';
import { StyleSheet, View } from 'react-native';
import { Artwork } from './Artwork';
import { Glass } from './Glass';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

export function ArtworkCard({
  track,
  size,
  rank,
  onPress,
  onLongPress,
}: {
  track: Track;
  size: number;
  rank?: number;
  onPress: (t: Track) => void;
  onLongPress?: (t: Track) => void;
}) {
  return (
    <PressableScale
      onPress={() => onPress(track)}
      onLongPress={onLongPress ? () => onLongPress(track) : undefined}
      delayLongPress={350}
      scaleTo={0.96}
      style={{ width: size }}
      accessibilityRole="button"
      accessibilityLabel={`${rank ? `Number ${rank}. ` : ''}${track.title} by ${track.artist}`}
      testID={`card-${track.id}`}
    >
      <View>
        <Artwork track={track} size={size} radius={size > 150 ? 18 : 14} shadow />
        {rank !== undefined && (
          <Glass radius={12} tone="dark" variant="clear" style={styles.rank}>
            <Text variant="caption" weight="700" style={styles.rankText}>
              {rank}
            </Text>
          </Glass>
        )}
      </View>
      <Text variant="callout" weight="600" numberOfLines={1} style={styles.title}>
        {track.title}
      </Text>
      <Text variant="footnote" tone="secondary" numberOfLines={1}>
        {track.artist}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  rank: { position: 'absolute', top: 10, left: 10, minWidth: 26, height: 24, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  rankText: { color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  title: { marginTop: 9 },
});
