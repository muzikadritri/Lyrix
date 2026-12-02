import { gradientFor, radii, type Track } from '@lyrix/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Icon } from './Icon';

export function Artwork({
  track,
  size,
  radius = radii.artwork,
  style,
  shadow = false,
}: {
  track: Pick<Track, 'artworkUrl' | 'album' | 'artist' | 'title'>;
  size: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  shadow?: boolean;
}) {
  const [a, b] = gradientFor(`${track.album ?? track.title}${track.artist}`);
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: radius },
        shadow && styles.shadow,
        style,
      ]}
    >
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
        <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        {track.artworkUrl ? (
          <Image
            source={{ uri: track.artworkUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={180}
            cachePolicy="memory-disk"
            recyclingKey={track.artworkUrl}
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.center]}>
            <Icon name="note" size={Math.max(14, size * 0.34)} color="rgba(255,255,255,0.75)" />
          </View>
        )}
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' }]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  shadow: {
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
  },
});
