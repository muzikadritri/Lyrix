import { formatTime, motion } from '@lyrix/shared';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { haptics } from '../lib/haptics';

/**
 * Apple-style scrubber: a thin bar that thickens under the finger. Dragging
 * previews the time; releasing seeks.
 */
export function Scrubber({ positionMs, durationMs, onSeek }: { positionMs: number; durationMs: number; onSeek: (ms: number) => void }) {
  const [width, setWidth] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const startX = useRef(0);
  const disabled = durationMs <= 0;

  const shown = drag ?? positionMs;
  const ratio = durationMs > 0 ? Math.min(1, Math.max(0, shown / durationMs)) : 0;

  const bar = useAnimatedStyle(() => ({
    height: withSpring(drag !== null ? 9 : 5, motion.spring.snappy),
  }));

  const toMs = (x: number) => Math.min(durationMs, Math.max(0, (x / Math.max(1, width)) * durationMs));

  return (
    <View>
      <View
        style={styles.hit}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !disabled}
        onMoveShouldSetResponder={() => !disabled}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e: GestureResponderEvent) => {
          startX.current = e.nativeEvent.locationX;
          haptics.selection();
          setDrag(toMs(e.nativeEvent.locationX));
        }}
        onResponderMove={(e: GestureResponderEvent) => setDrag(toMs(e.nativeEvent.locationX))}
        onResponderRelease={(e: GestureResponderEvent) => {
          onSeek(toMs(e.nativeEvent.locationX));
          setDrag(null);
        }}
        onResponderTerminate={() => setDrag(null)}
        accessibilityRole="adjustable"
        accessibilityLabel="Playback position"
        accessibilityValue={{ text: `${formatTime(shown)} of ${formatTime(durationMs)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'increment') onSeek(positionMs + 10_000);
          if (e.nativeEvent.actionName === 'decrement') onSeek(positionMs - 10_000);
        }}
        testID="scrubber"
      >
        <Animated.View style={[styles.track, bar]} pointerEvents="none">
          <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        </Animated.View>
      </View>
      <View style={styles.times} pointerEvents="none">
        <Text style={[styles.time, drag !== null && styles.timeActive]}>{formatTime(shown)}</Text>
        <Text style={[styles.time, drag !== null && styles.timeActive]}>-{formatTime(Math.max(0, durationMs - shown))}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 26, justifyContent: 'center' },
  track: { borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 5 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  time: { color: 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  timeActive: { color: '#FFFFFF' },
});
