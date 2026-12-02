import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ActionSheetHost } from '../src/components/ActionSheet';
import { ToastHost } from '../src/components/Toast';
import { core } from '../src/core';
import { useSettings } from '../src/hooks';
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
        }}
      />
      <Stack.Screen
        name="account"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.94],
          sheetGrabberVisible: true,
          sheetCornerRadius: 28,
          contentStyle: { backgroundColor: colors.groupedBackground },
        }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  const settings = useSettings();

  useEffect(() => {
    core
      .init()
      .catch(() => undefined)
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
