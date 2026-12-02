import type { NativeStackNavigationOptions } from 'expo-router';
import { Platform } from 'react-native';
import { hasLiquidGlass } from '../components/Glass';
import { useAppTheme } from '../theme';
import { material } from './platform';

/**
 * Header used by every tab's stack. On iOS it is the native large-title
 * header, transparent so content scrolls beneath it (glass scroll-edge effect
 * on iOS 26, a chrome blur before that). The Material design gets a flat top
 * app bar: left-aligned 22sp title on the background colour, no divider, an
 * on-surface back arrow.
 */
export function useLargeHeaderOptions(): NativeStackNavigationOptions {
  const { colors, isDark } = useAppTheme();
  if (material) {
    return {
      headerShadowVisible: false,
      headerTintColor: colors.text,
      headerStyle: { backgroundColor: colors.background },
      headerTitleAlign: 'left',
      headerTitleStyle: { color: colors.text, fontSize: 22, fontWeight: '600' },
      contentStyle: { backgroundColor: colors.background },
    };
  }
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
