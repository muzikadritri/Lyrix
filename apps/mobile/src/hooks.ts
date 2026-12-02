import { useStore, useSyncStatus as useSharedSyncStatus } from '@lyrix/shared/react';
import type { LibraryState, Session, Settings } from '@lyrix/shared';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { core } from './core';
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

/** Distance from the screen bottom to the floating tab bar. */
export function useTabBarBottom(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom > 0 ? Math.max(insets.bottom - 12, 10) : 12;
}

/** Bottom padding scroll views need so content clears the glass chrome. */
export function useContentBottomInset(): number {
  const bottom = useTabBarBottom();
  const hasTrack = usePlayer((s) => s.track !== null);
  return bottom + TAB_BAR_HEIGHT + (hasTrack ? MINI_PLAYER_HEIGHT + CHROME_GAP : 0) + 24;
}
