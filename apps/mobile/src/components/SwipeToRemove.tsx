import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { haptics } from '../lib/haptics';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

function RemoveAction({ progress, label, onPress }: { progress: SharedValue<number>; label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.6, 1], 'clamp') }],
    opacity: interpolate(progress.value, [0, 0.6, 1], [0, 0.8, 1], 'clamp'),
  }));
  return (
    <View style={[styles.action, { backgroundColor: colors.danger }]}>
      <Pressable onPress={onPress} style={styles.pressable} accessibilityRole="button" accessibilityLabel={label}>
        <Animated.View style={[styles.inner, style]}>
          <Icon name="trash" size={18} color="#FFFFFF" />
          <Text variant="caption" weight="600" style={styles.label}>
            {label}
          </Text>
        </Animated.View>
      </Pressable>
    </View>
  );
}

/** Row wrapper with the iOS swipe-left-to-remove gesture. */
export function SwipeToRemove({ children, label = 'Remove', onRemove }: { children: ReactNode; label?: string; onRemove: () => void }) {
  const { colors } = useAppTheme();
  return (
    <ReanimatedSwipeable
      friction={1.6}
      rightThreshold={44}
      overshootRight={false}
      onSwipeableWillOpen={() => haptics.selection()}
      renderRightActions={(progress, _translation, methods) => (
        <RemoveAction
          progress={progress}
          label={label}
          onPress={() => {
            haptics.warning();
            methods.close();
            onRemove();
          }}
        />
      )}
    >
      <View style={{ backgroundColor: colors.background }}>{children}</View>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  action: { width: 92 },
  pressable: { flex: 1 },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  label: { color: '#FFFFFF' },
});
