import { useEffect } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useAppTheme } from '../theme';

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useAppTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [t]);
  const animated = useAnimatedStyle(() => ({ opacity: 0.55 + t.value * 0.45 }));
  return <Animated.View style={[{ backgroundColor: colors.skeleton, borderRadius: 8 }, style, animated]} />;
}

export function TrackRowSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.row}>
          <Skeleton style={styles.art} />
          <View style={styles.lines}>
            <Skeleton style={[styles.line, { width: `${62 - (i % 3) * 12}%` }]} />
            <Skeleton style={[styles.line, styles.short, { width: `${42 - (i % 2) * 10}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, height: 68 },
  art: { width: 52, height: 52, borderRadius: 10 },
  lines: { flex: 1, marginLeft: 14, gap: 8 },
  line: { height: 13 },
  short: { height: 11 },
});
