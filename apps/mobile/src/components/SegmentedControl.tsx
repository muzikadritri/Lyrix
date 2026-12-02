import { motion } from '@lyrix/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { haptics } from '../lib/haptics';
import { material } from '../lib/platform';
import { useAppTheme } from '../theme';
import { Icon } from './Icon';
import { useRipple } from './PressableScale';
import { Text } from './Text';

type SegmentedProps<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Single-choice segmented control: iOS gets a sliding, springy thumb; the
 * Material design uses outlined segmented buttons with a tonal, checked
 * selection.
 */
export function SegmentedControl<T extends string>(props: SegmentedProps<T>) {
  return material ? <SegmentedButtons {...props} /> : <AppleSegmented {...props} />;
}

function SegmentedButtons<T extends string>({ options, value, onChange, style }: SegmentedProps<T>) {
  const { colors } = useAppTheme();
  const ripple = useRipple();
  return (
    <View style={[styles.mTrack, { borderColor: colors.outline }, style]} accessibilityRole="radiogroup">
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            android_ripple={ripple}
            style={[
              styles.mSegment,
              i > 0 && { borderLeftWidth: 1, borderLeftColor: colors.outline },
              selected && { backgroundColor: colors.accentContainer },
            ]}
            onPress={() => {
              if (!selected) {
                haptics.selection();
                onChange(o.value);
              }
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
          >
            {selected ? <Icon name="check" size={18} color={colors.onAccentContainer} /> : null}
            <Text
              variant="subhead"
              weight="500"
              numberOfLines={1}
              style={{ color: selected ? colors.onAccentContainer : colors.text }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function AppleSegmented<T extends string>({ options, value, onChange, style }: SegmentedProps<T>) {
  const { colors, isDark } = useAppTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width > 0 ? (width - 4) / options.length : 0;
  const thumb = useAnimatedStyle(() => ({
    width: segment,
    transform: [{ translateX: withSpring(index * segment, motion.spring.snappy) }],
  }));
  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: colors.surfaceStrong }, style]}
      accessibilityRole="tablist"
    >
      {segment > 0 && (
        <Animated.View
          style={[
            styles.thumb,
            { backgroundColor: isDark ? 'rgba(255,255,255,0.18)' : '#FFFFFF' },
            thumb,
          ]}
        />
      )}
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            style={styles.segment}
            onPress={() => {
              if (!selected) {
                haptics.selection();
                onChange(o.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text variant="footnote" weight={selected ? '600' : '500'} tone={selected ? 'primary' : 'secondary'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', height: 34, borderRadius: 10, padding: 2 },
  thumb: {
    position: 'absolute',
    top: 2,
    left: 2,
    bottom: 2,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  mTrack: { flexDirection: 'row', height: 40, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  mSegment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
});
