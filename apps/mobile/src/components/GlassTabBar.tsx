import { motion } from '@lyrix/shared';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { TAB_BAR_HEIGHT, useTabBarBottom } from '../hooks';
import { haptics } from '../lib/haptics';
import { useAppTheme } from '../theme';
import { Glass } from './Glass';
import { Icon, type IconName } from './Icon';
import { MiniPlayer } from './MiniPlayer';
import { Text } from './Text';

const TABS: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  '(home)': { label: 'Home', icon: 'home', iconActive: 'homeFill' },
  search: { label: 'Search', icon: 'search', iconActive: 'search' },
  library: { label: 'Library', icon: 'library', iconActive: 'libraryFill' },
  settings: { label: 'Settings', icon: 'settings', iconActive: 'settingsFill' },
};

/**
 * Floating Liquid Glass tab bar with a springy selection lens, plus the
 * mini player docked above it.
 */
export function GlassTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors, isDark } = useAppTheme();
  const bottom = useTabBarBottom();
  const [width, setWidth] = useState(0);
  const routes = state.routes.filter((r) => TABS[r.name]);
  const activeKey = state.routes[state.index]?.key;
  const activeIndex = Math.max(0, routes.findIndex((r) => r.key === activeKey));
  const itemWidth = width > 0 ? (width - 12) / routes.length : 0;

  const lens = useAnimatedStyle(() => ({
    width: itemWidth,
    transform: [{ translateX: withSpring(activeIndex * itemWidth, motion.spring.gentle) }],
  }));

  return (
    <View pointerEvents="box-none" style={[styles.container, { bottom }]}>
      <MiniPlayer />
      <Glass radius={TAB_BAR_HEIGHT / 2} interactive style={styles.bar}>
        <View style={styles.items} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
          {itemWidth > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[styles.lens, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(14,13,18,0.06)' }, lens]}
            />
          )}
          {routes.map((route, index) => {
            const tab = TABS[route.name]!;
            const focused = index === activeIndex;
            const options = descriptors[route.key]?.options;
            const color = focused ? colors.accent : colors.textSecondary;
            const onPress = () => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                haptics.selection();
                navigateToTab(route.key);
              }
            };
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
                style={styles.item}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={options?.tabBarAccessibilityLabel ?? tab.label}
                testID={`tab-${tab.label.toLowerCase()}`}
              >
                <Icon name={focused ? tab.iconActive : tab.icon} size={21} color={color} weight={focused ? 'semibold' : 'regular'} />
                <Text variant="micro" style={[styles.label, { color }]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { position: 'absolute', left: 16, right: 16 },
  bar: {
    height: TAB_BAR_HEIGHT,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
  },
  items: { flex: 1, flexDirection: 'row', paddingHorizontal: 6, alignItems: 'center' },
  lens: { position: 'absolute', left: 6, top: 5, bottom: 5, borderRadius: (TAB_BAR_HEIGHT - 10) / 2 },
  item: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { marginTop: 1 },
});
