import { gradientFor, type Playlist } from '@lyrix/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import { Icon } from './Icon';

/** 2×2 mosaic of the first four artworks, or a branded gradient for empty playlists. */
export function PlaylistArt({ playlist, size, radius = 16 }: { playlist: Playlist; size: number; radius?: number }) {
  const arts = playlist.tracks.map((t) => t.artworkUrl).filter((u): u is string => Boolean(u)).slice(0, 4);
  const [a, b] = gradientFor(playlist.name);
  const half = size / 2;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden' }}>
      <LinearGradient colors={[a, b]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {arts.length >= 4 ? (
        <View style={styles.grid}>
          {arts.map((uri, i) => (
            <Image key={`${uri}-${i}`} source={{ uri }} style={{ width: half, height: half }} contentFit="cover" transition={150} />
          ))}
        </View>
      ) : arts.length > 0 ? (
        <Image source={{ uri: arts[0] }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Icon name="playlist" size={size * 0.3} color="rgba(255,255,255,0.85)" />
        </View>
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
