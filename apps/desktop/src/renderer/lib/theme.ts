import { cssEasing, immersive, motion, radii, themes, type Settings, type ThemeName } from '@lyrix/shared';
import { useEffect, useState } from 'react';
import { bridge } from './bridge';

const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** One-time tokens that don't change with the theme. */
export function installStaticTokens() {
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(radii)) root.setProperty(`--radius-${kebab(k)}`, `${v}px`);
  for (const [k, v] of Object.entries(motion.duration)) root.setProperty(`--dur-${k}`, `${v}ms`);
  for (const k of Object.keys(motion.easing) as (keyof typeof motion.easing)[]) root.setProperty(`--ease-${k}`, cssEasing(k));
  for (const [k, v] of Object.entries(immersive)) root.setProperty(`--im-${kebab(k)}`, v);
}

export function applyTheme(theme: ThemeName, material: boolean) {
  const root = document.documentElement;
  const colors = themes[theme];
  for (const [k, v] of Object.entries(colors)) root.style.setProperty(`--c-${kebab(k)}`, v);
  root.dataset.theme = theme;
  root.dataset.material = material ? 'on' : 'off';
  root.style.colorScheme = theme;
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

export function useSystemTheme(): ThemeName {
  const [dark, setDark] = useState(darkQuery.matches);
  useEffect(() => {
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    darkQuery.addEventListener('change', on);
    return () => darkQuery.removeEventListener('change', on);
  }, []);
  return dark ? 'dark' : 'light';
}

/** Resolve the user's theme preference, apply it, and tell the main process. */
export function useThemeSync(settings: Settings, supportsMaterial: boolean): ThemeName {
  const system = useSystemTheme();
  const theme: ThemeName = settings.theme === 'system' ? system : settings.theme;
  const material = supportsMaterial && settings.windowMaterial !== 'none';
  useEffect(() => {
    applyTheme(theme, material);
    bridge.app.setWindowMaterial(supportsMaterial ? settings.windowMaterial : 'none', theme);
  }, [theme, material, supportsMaterial, settings.windowMaterial]);
  useEffect(() => {
    bridge.app.setCloseToTray(settings.minimizeToTray);
  }, [settings.minimizeToTray]);
  return theme;
}
