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

export function textStyle(variant: TypeVariant): TextStyle {
  const t = mobileType[variant];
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
