import {
  immersive,
  lyricSizes,
  motion,
  palette,
  radii,
  spacing,
  themes,
  type,
  type ThemeColors,
  type ThemeName,
  type TypeStyle,
} from '@lyrix/shared';
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { Appearance, Platform, useColorScheme, type TextStyle } from 'react-native';
import { material } from './lib/platform';

/**
 * The shared type ramp, re-tuned to iOS Human Interface sizes (17pt body,
 * 34pt large title). Names and weights stay identical to the desktop app so
 * both platforms speak the same design language.
 */
export const mobileType = {
  ...type,
  display: { ...type.display, size: 34, lineHeight: 41, letterSpacing: -0.4 },
  title1: { ...type.title1, size: 28, lineHeight: 34 },
  title2: { ...type.title2, size: 22, lineHeight: 28 },
  title3: { ...type.title3, size: 20, lineHeight: 25 },
  headline: { ...type.headline, size: 17, lineHeight: 22, letterSpacing: -0.4 },
  body: { ...type.body, size: 17, lineHeight: 22, letterSpacing: -0.4 },
  callout: { ...type.callout, size: 16, lineHeight: 21, letterSpacing: -0.3 },
  subhead: { size: 15, lineHeight: 20, weight: '400', letterSpacing: -0.2 } as TypeStyle,
  footnote: { ...type.footnote, size: 13, lineHeight: 18, letterSpacing: -0.08 },
  caption: { ...type.caption, size: 12, lineHeight: 16, letterSpacing: 0 },
  micro: { size: 10, lineHeight: 12, weight: '600', letterSpacing: 0.1 } as TypeStyle,
};
export type TypeVariant = keyof typeof mobileType;

/**
 * The same ramp re-tuned for Roboto and the Material 3 type scale (16sp body,
 * 22sp titles, open letter-spacing). Weights stay those of the shared ramp.
 */
export const materialType: Record<TypeVariant, TypeStyle> = {
  ...type,
  display: { ...type.display, size: 32, lineHeight: 40, letterSpacing: 0 },
  title1: { ...type.title1, size: 28, lineHeight: 36, letterSpacing: 0 },
  title2: { ...type.title2, size: 22, lineHeight: 28, letterSpacing: 0 },
  title3: { ...type.title3, size: 20, lineHeight: 26, letterSpacing: 0 },
  headline: { ...type.headline, size: 16, lineHeight: 24, letterSpacing: 0.15 },
  body: { ...type.body, size: 16, lineHeight: 24, letterSpacing: 0.15 },
  callout: { ...type.callout, size: 15, lineHeight: 22, letterSpacing: 0.1 },
  subhead: { size: 14, lineHeight: 20, weight: '400', letterSpacing: 0.25 },
  footnote: { ...type.footnote, size: 13, lineHeight: 18, letterSpacing: 0.2 },
  caption: { ...type.caption, size: 12, lineHeight: 16, letterSpacing: 0.4 },
  micro: { size: 12, lineHeight: 16, weight: '500', letterSpacing: 0.5 },
};

const ramp: Record<TypeVariant, TypeStyle> = material ? materialType : mobileType;

export function textStyle(variant: TypeVariant): TextStyle {
  const t = ramp[variant];
  return {
    fontSize: t.size,
    lineHeight: t.lineHeight,
    fontWeight: t.weight,
    letterSpacing: t.letterSpacing,
  };
}

export interface AppTheme {
  name: ThemeName;
  isDark: boolean;
  colors: ThemeColors & {
    /** Opaque grouped-list background (iOS Settings style). */
    groupedBackground: string;
    /** Opaque cell background for grouped lists. */
    cell: string;
    separator: string;
    skeleton: string;
    /* Material 3 roles, used by the Android design (see lib/platform.ts). */
    /** Navigation bar, segmented-button track. */
    container: string;
    /** Search bar, tonal icon buttons. */
    containerHigh: string;
    /** Bottom sheets, dialogs, menus. */
    sheet: string;
    /** Raised cards that float over content (mini player). */
    raised: string;
    /** Tonal accent fill: selected nav item, selected segment, tonal buttons. */
    accentContainer: string;
    onAccentContainer: string;
    outline: string;
    ripple: string;
    scrim: string;
    /** Snackbars. */
    inverseSurface: string;
    inverseText: string;
    inverseAccent: string;
  };
}

function buildTheme(name: ThemeName): AppTheme {
  const base = themes[name];
  const isDark = name === 'dark';
  return {
    name,
    isDark,
    colors: {
      ...base,
      groupedBackground: isDark ? palette.ink[900] : '#F2F1F6',
      cell: isDark ? palette.ink[800] : '#FFFFFF',
      separator: isDark ? 'rgba(255,255,255,0.09)' : 'rgba(14,13,18,0.1)',
      skeleton: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(14,13,18,0.06)',
      container: isDark ? palette.ink[800] : '#ECEBF1',
      containerHigh: isDark ? '#25242C' : '#E5E4EB',
      sheet: isDark ? '#1F1E25' : '#FFFFFF',
      raised: isDark ? '#2A2931' : '#FFFFFF',
      accentContainer: isDark ? 'rgba(255,92,61,0.22)' : 'rgba(232,69,42,0.14)',
      onAccentContainer: isDark ? palette.ember[200] : palette.ember[800],
      outline: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(14,13,18,0.24)',
      ripple: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(14,13,18,0.1)',
      scrim: 'rgba(0,0,0,0.42)',
      inverseSurface: isDark ? palette.ink[100] : palette.ink[700],
      inverseText: isDark ? palette.ink[900] : palette.ink[50],
      inverseAccent: isDark ? palette.ember[700] : palette.ember[300],
    },
  };
}

const THEMES: Record<ThemeName, AppTheme> = { dark: buildTheme('dark'), light: buildTheme('light') };

const ThemeContext = createContext<AppTheme>(THEMES.dark);

export function ThemeProvider({ preference, children }: { preference: 'system' | 'dark' | 'light'; children: ReactNode }) {
  const system = useColorScheme();
  // Make native chrome (alerts, keyboards, search bars, sheets) follow the in-app choice.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference);
  }, [preference]);
  const name: ThemeName = preference === 'system' ? (system === 'light' ? 'light' : 'dark') : preference;
  const value = useMemo(() => THEMES[name], [name]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme(): AppTheme {
  return useContext(ThemeContext);
}

export { immersive, lyricSizes, motion, palette, radii, spacing };
