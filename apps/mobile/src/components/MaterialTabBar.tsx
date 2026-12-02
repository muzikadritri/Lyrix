import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHROME_GAP, NAV_BAR_HEIGHT } from '../hooks';
import { haptics } from '../lib/haptics';
import { useAppTheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { MiniPlayer } from './MiniPlayer';
import { useRipple } from './PressableScale';
import { Text } from './Text';

const TABS: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  '(home)': { label: 'Home', icon: 'home', iconActive: 'homeFill' },
  search: { label: 'Search', icon: 'search', iconActive: 'search' },
  library: { label: 'Library', icon: 'library', iconActive: 'libraryFill' },
  settings: { label: 'Settings', icon: 'settings', iconActive: 'settingsFill' },
};

/** Material 3 easing ("emphasized decelerate") for the indicator. */
const EMPHASIZED = Easing.bezier(0.05, 0.7, 0.1, 1);

function ActiveIndicator({ focused, color }: { focused: boolean; color: string }) {
  const t = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    t.value = withTiming(focused ? 1 : 0, { duration: focused ? 350 : 150, easing: EMPHASIZED });
  }, [focused, t]);
  const style = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scaleX: 0.4 + 0.6 * t.value }] }));
  return <Animated.View pointerEvents="none" style={[styles.indicator, { backgroundColor: color }, style]} />;
}

function Destination({
  label,
  icon,
  focused,
  onPress,
  onLongPress,
  accessibilityLabel,
}: {
  label: string;
  icon: IconName;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  accessibilityLabel: string;
}) {
  const { colors } = useAppTheme();
  const ripple = useRipple({ borderless: true, radius: 32 });
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.item}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={accessibilityLabel}
      testID={`tab-${label.toLowerCase()}`}
    >
      <View style={styles.iconWrap}>
        <ActiveIndicator focused={focused} color={colors.accentContainer} />
        {/* The ripple lives on the indicator-sized pill, as in Material 3. */}
        <Pressable onPress={onPress} onLongPress={onLongPress} android_ripple={ripple} style={styles.iconHit} importantForAccessibility="no" accessible={false}>
          <Icon name={icon} size={24} color={focused ? colors.onAccentContainer : colors.textSecondary} />
        </Pressable>
      </View>
      <Text
        variant="micro"
        weight={focused ? '700' : '500'}
        style={{ color: focused ? colors.text : colors.textSecondary }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Material 3 navigation bar: full width, edge to edge under the system
 * navigation, a pill indicator behind the selected (filled) icon and labels
 * on every destination. The mini player docks above it as a card.
 */
export function MaterialTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter((r) => TABS[r.name]);
  const activeKey = state.routes[state.index]?.key;

  return (
    <View pointerEvents="box-none" style={styles.container}>
      <View pointerEvents="box-none" style={styles.mini}>
        <MiniPlayer />
      </View>
      <View style={[styles.bar, { backgroundColor: colors.container, paddingBottom: insets.bottom }]}>
        {routes.map((route) => {
          const tab = TABS[route.name]!;
          const focused = route.key === activeKey;
          const options = descriptors[route.key]?.options;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptics.selection();
              navigateToTab(route.key);
            }
          };
          return (
            <Destination
              key={route.key}
              label={tab.label}
              icon={focused ? tab.iconActive : tab.icon}
              focused={focused}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? tab.label}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  mini: { paddingHorizontal: 8, marginBottom: CHROME_GAP },
  bar: { flexDirection: 'row' },
  item: { flex: 1, height: NAV_BAR_HEIGHT, alignItems: 'center', paddingTop: 12, gap: 4 },
  iconWrap: { width: 64, height: 32, alignItems: 'center', justifyContent: 'center' },
  indicator: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 16 },
  iconHit: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
