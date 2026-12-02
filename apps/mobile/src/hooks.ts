import { useStore, useSyncStatus as useSharedSyncStatus } from '@lyrix/shared/react';
import type { LibraryState, Session, Settings } from '@lyrix/shared';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { core } from './core';
import { material } from './lib/platform';
import { player, type PlayerSnapshot } from './player/controller';

export function useSettings(): Settings {
  return useStore(core.settings);
}

export function useLibrary<S>(selector: (state: LibraryState) => S): S {
  return useStore(core.library, selector);
}

export function useSession(): Session | null {
  return useStore(core.session);
}

export function useSyncStatus() {
  return useSharedSyncStatus(core.sync);
}

export function usePlayer<S>(selector: (s: PlayerSnapshot) => S): S {
  return useStore(player.store, selector);
}

/** Re-renders every `intervalMs` while `active`, returning the playback position. */
export function usePlaybackPosition(active: boolean, intervalMs = 250): number {
  const [pos, setPos] = useState(() => player.position());
  useEffect(() => {
    setPos(player.position());
    if (!active) return;
    const id = setInterval(() => setPos(player.position()), intervalMs);
    return () => clearInterval(id);
  }, [active, intervalMs]);
  return pos;
}

/* ------------------------------ Bottom chrome ----------------------------- */

export const TAB_BAR_HEIGHT = 62;
export const MINI_PLAYER_HEIGHT = 58;
export const CHROME_GAP = 8;

/** Material navigation bar (without the system navigation inset below it). */
export const NAV_BAR_HEIGHT = 80;
/** Material mini player docked above the navigation bar. */
export const MATERIAL_MINI_PLAYER_HEIGHT = 64;

/** Distance from the screen bottom to the floating tab bar. */
export function useTabBarBottom(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom > 0 ? Math.max(insets.bottom - 12, 10) : 12;
}

/** Height of the bottom chrome on the tab screens: tab/navigation bar plus the mini player. */
export function useBottomChromeHeight(): number {
  const insets = useSafeAreaInsets();
  const floatingBottom = useTabBarBottom();
  const hasTrack = usePlayer((s) => s.track !== null);
  if (material) return insets.bottom + NAV_BAR_HEIGHT + (hasTrack ? MATERIAL_MINI_PLAYER_HEIGHT + CHROME_GAP : 0);
  return floatingBottom + TAB_BAR_HEIGHT + (hasTrack ? MINI_PLAYER_HEIGHT + CHROME_GAP : 0);
}

/** Bottom padding scroll views need so content clears the glass chrome. */
export function useContentBottomInset(): number {
  return useBottomChromeHeight() + (material ? 16 : 24);
}

/**
 * Android hardware/gesture back: while `active` and the screen is focused,
 * `onBack` runs first. Return true from it to consume the event (e.g. leave
 * an edit mode instead of leaving the screen).
 */
export function useBackHandler(active: boolean, onBack: () => boolean) {
  const handler = useRef(onBack);
  handler.current = onBack;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== 'android' || !active) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => handler.current());
      return () => sub.remove();
    }, [active]),
  );
}
