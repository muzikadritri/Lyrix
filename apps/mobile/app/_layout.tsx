import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider as NavigationThemeProvider, type Href } from 'expo-router';
import { NavigationBar } from 'expo-navigation-bar';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform, Settings } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ActionSheetHost } from '../src/components/ActionSheet';
import { loadIconFonts } from '../src/components/Icon';
import { ToastHost } from '../src/components/Toast';
import { core } from '../src/core';
import { useSettings } from '../src/hooks';
import { material } from '../src/lib/platform';
import { ThemeProvider, useAppTheme } from '../src/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ fade: true, duration: 280 });

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

function NavigationTheme({ children }: { children: ReactNode }) {
  const { colors, isDark } = useAppTheme();
  const theme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.backgroundElevated,
        text: colors.text,
        border: colors.border,
        notification: colors.accent,
      },
    };
  }, [colors, isDark]);
  return (
    <NavigationThemeProvider value={theme}>
      {children}
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {/* Android: navigation-button contrast follows the in-app theme (no-op elsewhere). */}
      <NavigationBar style={isDark ? 'light' : 'dark'} />
    </NavigationThemeProvider>
  );
}

function AppStack() {
  const { colors } = useAppTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="player"
        options={{
          presentation: Platform.OS === 'ios' ? 'modal' : 'fullScreenModal',
          contentStyle: { backgroundColor: '#08080B' },
          gestureEnabled: true,
          // Android: the lyrics player rises from the mini player and back/the chevron lowers it.
          ...(Platform.OS === 'android' ? { animation: 'slide_from_bottom' as const } : null),
        }}
      />
      <Stack.Screen
        name="account"
        options={
          material
            ? {
                // A Material full-screen dialog (close button, title) rather than a bottom sheet,
                // so the sign-in form gets the whole screen above the keyboard.
                presentation: 'fullScreenModal',
                animation: 'slide_from_bottom',
                contentStyle: { backgroundColor: colors.groupedBackground },
              }
            : {
                presentation: 'formSheet',
                sheetAllowedDetents: [0.94],
                sheetGrabberVisible: true,
                sheetCornerRadius: 28,
                contentStyle: { backgroundColor: colors.groupedBackground },
              }
        }
      />
    </Stack>
  );
}

/**
 * iOS launch argument `-LyrixOpenRoute <path>` (e.g. `/search`): opens that
 * screen at start-up. Only developer tools can pass launch arguments (Xcode,
 * `xcrun simctl launch`); CI uses it because iOS asks "Open in Lyrix?" before
 * following a lyrix:// link from simctl.
 */
function launchRoute(): string | null {
  if (Platform.OS !== 'ios') return null;
  try {
    const route = Settings.get('LyrixOpenRoute');
    return typeof route === 'string' && route.startsWith('/') ? route : null;
  } catch {
    return null;
  }
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const settings = useSettings();

  useEffect(() => {
    // Icon fonts load behind the splash screen (Android/web; instant on iOS).
    Promise.all([core.init().catch(() => undefined), loadIconFonts()])
      .finally(() => {
        setReady(true);
        SplashScreen.hideAsync().catch(() => undefined);
      });
  }, []);

  // Persist and push pending edits whenever the app leaves the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') void core.flush();
      if (state === 'active') void core.syncNow();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const route = launchRoute();
    if (!route) return;
    // navigate (not push): "/" or a tab that is already showing stays a single screen.
    const id = setTimeout(() => router.navigate(route as Href), 400);
    return () => clearTimeout(id);
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider preference={settings.theme}>
        <NavigationTheme>
          <AppStack />
          <ToastHost />
          <ActionSheetHost />
        </NavigationTheme>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
