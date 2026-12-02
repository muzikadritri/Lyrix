/**
 * Lyrix design system — the single source of truth for brand, color, type,
 * spacing, radius and motion. Both the Windows (Electron) and iPhone (Expo)
 * apps consume these values; each platform maps them onto its own primitives
 * (CSS custom properties on desktop, StyleSheet values on iOS).
 */

export const brand = {
  name: 'Lyrix',
  tagline: 'Every word, right on time.',
  /** Installer / executable base name required by the Windows deliverable. */
  windowsArtifactName: 'MusicLyrics',
  bundleId: 'app.lyrix.mobile',
  appId: 'app.lyrix.desktop',
} as const;

/** Raw palette. Prefer semantic theme colors in UI code. */
export const palette = {
  ember: {
    50: '#FFF3EF',
    100: '#FFE1D7',
    200: '#FFC0AD',
    300: '#FF9B7F',
    400: '#FF7656',
    500: '#FF5C3D',
    600: '#E8452A',
    700: '#BF331D',
    800: '#8F2614',
    900: '#5E190D',
  },
  ink: {
    0: '#FFFFFF',
    50: '#F6F5F8',
    100: '#ECEBF0',
    200: '#D9D7E0',
    300: '#B8B5C3',
    400: '#8E8A9C',
    500: '#6A6677',
    600: '#4A4755',
    700: '#2E2C36',
    800: '#1C1B22',
    850: '#15141A',
    900: '#0E0D12',
    950: '#08080B',
  },
  signal: {
    success: '#34C77B',
    warning: '#FFB020',
    danger: '#FF4D5E',
    info: '#4DA3FF',
  },
} as const;

export type ThemeName = 'dark' | 'light';
export type ThemePreference = ThemeName | 'system';

export interface ThemeColors {
  /** App background behind everything. */
  background: string;
  /** Slightly raised background (sidebars, grouped lists). */
  backgroundElevated: string;
  /** Default card / row surface. */
  surface: string;
  /** Hovered / pressed surface. */
  surfaceHover: string;
  /** Strong surface for inputs and segmented controls. */
  surfaceStrong: string;
  /** Translucent fill used for glass panels (paired with blur). */
  glass: string;
  /** Hairline highlight on the top edge of glass panels. */
  glassHighlight: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  textOnAccent: string;
  accent: string;
  accentHover: string;
  accentMuted: string;
  /** Lyrics: the currently sung line. */
  lyricActive: string;
  /** Lyrics: lines that are not active. */
  lyricInactive: string;
  /** Lyrics: lines that have already been sung. */
  lyricPast: string;
  success: string;
  warning: string;
  danger: string;
  overlay: string;
  shadow: string;
}

export const themes: Record<ThemeName, ThemeColors> = {
  dark: {
    background: palette.ink[900],
    backgroundElevated: palette.ink[850],
    surface: 'rgba(255,255,255,0.05)',
    surfaceHover: 'rgba(255,255,255,0.09)',
    surfaceStrong: 'rgba(255,255,255,0.12)',
    glass: 'rgba(28,27,34,0.55)',
    glassHighlight: 'rgba(255,255,255,0.14)',
    border: 'rgba(255,255,255,0.08)',
    borderStrong: 'rgba(255,255,255,0.16)',
    text: '#F6F5F8',
    textSecondary: 'rgba(246,245,248,0.66)',
    textTertiary: 'rgba(246,245,248,0.42)',
    textOnAccent: '#FFFFFF',
    accent: palette.ember[500],
    accentHover: palette.ember[400],
    accentMuted: 'rgba(255,92,61,0.16)',
    lyricActive: '#FFFFFF',
    lyricInactive: 'rgba(255,255,255,0.34)',
    lyricPast: 'rgba(255,255,255,0.22)',
    success: palette.signal.success,
    warning: palette.signal.warning,
    danger: palette.signal.danger,
    overlay: 'rgba(8,8,11,0.6)',
    shadow: 'rgba(0,0,0,0.5)',
  },
  light: {
    background: palette.ink[50],
    backgroundElevated: palette.ink[0],
    surface: 'rgba(14,13,18,0.04)',
    surfaceHover: 'rgba(14,13,18,0.07)',
    surfaceStrong: 'rgba(14,13,18,0.08)',
    glass: 'rgba(255,255,255,0.62)',
    glassHighlight: 'rgba(255,255,255,0.9)',
    border: 'rgba(14,13,18,0.08)',
    borderStrong: 'rgba(14,13,18,0.16)',
    text: palette.ink[900],
    textSecondary: 'rgba(14,13,18,0.64)',
    textTertiary: 'rgba(14,13,18,0.42)',
    textOnAccent: '#FFFFFF',
    accent: palette.ember[600],
    accentHover: palette.ember[500],
    accentMuted: 'rgba(232,69,42,0.12)',
    lyricActive: palette.ink[900],
    lyricInactive: 'rgba(14,13,18,0.32)',
    lyricPast: 'rgba(14,13,18,0.2)',
    success: '#1E9E5C',
    warning: '#C98500',
    danger: '#E0283A',
    overlay: 'rgba(14,13,18,0.32)',
    shadow: 'rgba(14,13,18,0.18)',
  },
};

/**
 * The lyrics screen sits on top of blurred artwork, so it always uses light
 * text regardless of the app theme.
 */
export const immersive = {
  scrim: 'rgba(8,8,11,0.45)',
  text: '#FFFFFF',
  textSecondary: 'rgba(255,255,255,0.7)',
  lyricActive: '#FFFFFF',
  lyricInactive: 'rgba(255,255,255,0.38)',
  lyricPast: 'rgba(255,255,255,0.24)',
  glass: 'rgba(255,255,255,0.12)',
  glassBorder: 'rgba(255,255,255,0.18)',
} as const;

/** 4pt spacing scale. */
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  7: 28,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  artwork: 12,
  artworkLarge: 22,
  pill: 999,
} as const;

export interface TypeStyle {
  size: number;
  lineHeight: number;
  weight: '400' | '500' | '600' | '700' | '800';
  letterSpacing: number;
}

/**
 * Type ramp. iOS uses SF Pro (system) and the desktop uses Segoe UI Variable
 * on Windows 11 — both are optical-size aware system faces, so the ramp is
 * defined once and each platform resolves the family.
 */
export const type = {
  display: { size: 34, lineHeight: 40, weight: '800', letterSpacing: -0.6 },
  title1: { size: 28, lineHeight: 34, weight: '700', letterSpacing: -0.4 },
  title2: { size: 22, lineHeight: 28, weight: '700', letterSpacing: -0.3 },
  title3: { size: 19, lineHeight: 24, weight: '600', letterSpacing: -0.2 },
  headline: { size: 16, lineHeight: 21, weight: '600', letterSpacing: -0.1 },
  body: { size: 15, lineHeight: 21, weight: '400', letterSpacing: 0 },
  callout: { size: 14, lineHeight: 19, weight: '500', letterSpacing: 0 },
  footnote: { size: 13, lineHeight: 18, weight: '400', letterSpacing: 0 },
  caption: { size: 12, lineHeight: 16, weight: '500', letterSpacing: 0.1 },
  lyric: { size: 30, lineHeight: 38, weight: '800', letterSpacing: -0.5 },
} satisfies Record<string, TypeStyle>;

export const fontFamilies = {
  windows: '"Segoe UI Variable Display", "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif',
  windowsText: '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, sans-serif',
  mono: '"Cascadia Code", "SF Mono", Consolas, monospace',
  /** iOS resolves `System` to SF Pro with automatic optical sizing. */
  ios: 'System',
} as const;

/** Lyric size presets exposed in settings on both platforms. */
export const lyricSizes = {
  small: { size: 24, lineHeight: 31 },
  medium: { size: 30, lineHeight: 38 },
  large: { size: 38, lineHeight: 46 },
} as const;
export type LyricSize = keyof typeof lyricSizes;

/**
 * Motion. Durations in ms; cubic-bezier control points for CSS; spring
 * configs are shaped for Reanimated (`withSpring`) and Motion (framer).
 */
export const motion = {
  duration: {
    instant: 90,
    fast: 160,
    base: 240,
    slow: 380,
    lyric: 520,
  },
  easing: {
    standard: [0.2, 0, 0, 1] as const,
    emphasized: [0.3, 0, 0, 1] as const,
    decelerate: [0, 0, 0, 1] as const,
    accelerate: [0.3, 0, 1, 1] as const,
  },
  spring: {
    /** Snappy UI feedback (buttons, toggles). */
    snappy: { damping: 26, stiffness: 420, mass: 1 },
    /** Default for sheets and page transitions. */
    gentle: { damping: 30, stiffness: 260, mass: 1 },
    /** Lyrics line focus — soft and slightly slow, like a breath. */
    lyric: { damping: 22, stiffness: 120, mass: 1 },
  },
  /** Stagger between neighbouring lyric lines as the list scrolls. */
  lyricStaggerMs: 32,
} as const;

export function cssEasing(name: keyof typeof motion.easing): string {
  const [a, b, c, d] = motion.easing[name];
  return `cubic-bezier(${a}, ${b}, ${c}, ${d})`;
}

export const layout = {
  desktop: {
    titleBarHeight: 44,
    sidebarWidth: 248,
    sidebarCollapsedWidth: 76,
    playerBarHeight: 84,
    contentMaxWidth: 1240,
    minWidth: 940,
    minHeight: 620,
  },
  mobile: {
    tabBarHeight: 64,
    miniPlayerHeight: 60,
    screenPadding: 20,
  },
} as const;

/**
 * Deterministic two-stop gradient derived from a string (artist/album),
 * used as a placeholder while artwork loads and for tracks without art.
 */
export function gradientFor(seed: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  const hue = Math.abs(hash) % 360;
  const hue2 = (hue + 38) % 360;
  return [`hsl(${hue}, 62%, 44%)`, `hsl(${hue2}, 70%, 22%)`];
}
