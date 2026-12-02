import type { NativeStackNavigationOptions } from 'expo-router';
import { Platform } from 'react-native';
import { hasLiquidGlass } from '../components/Glass';
import { useAppTheme } from '../theme';

/**
 * Native large-title header used by every tab's stack. On iOS the header is
 * transparent so content scrolls beneath it (glass scroll-edge effect on
 * iOS 26, a chrome blur before that).
 */
export function useLargeHeaderOptions(): NativeStackNavigationOptions {
  const { colors, isDark } = useAppTheme();
  const ios = Platform.OS === 'ios';
  return {
    headerLargeTitle: true,
    headerTransparent: ios,
    headerBlurEffect: ios && !hasLiquidGlass() ? (isDark ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight') : undefined,
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    headerTintColor: colors.accent,
    headerStyle: ios ? undefined : { backgroundColor: colors.background },
    headerTitleStyle: { color: colors.text },
    headerLargeTitleStyle: { color: colors.text },
    headerBackButtonDisplayMode: 'minimal',
    contentStyle: { backgroundColor: colors.background },
  };
}
