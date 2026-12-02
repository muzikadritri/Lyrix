import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { Store } from './store';
import type { SyncEngine, SyncStatus } from './sync';

/**
 * Subscribe a component to a slice of a store. The selector result is
 * memoised by reference so unrelated updates don't re-render.
 */
export function useStore<T, S = T>(store: Store<T>, selector?: (state: T) => S): S {
  const select = selector ?? ((s: T) => s as unknown as S);
  const cache = useRef<{ state: T; select: (s: T) => S; value: S } | null>(null);
  const getSnapshot = useCallback(() => {
    const state = store.getState();
    const c = cache.current;
    if (c && c.state === state && c.select === select) return c.value;
    const value = select(state);
    // Keep the previous reference when the selected value is unchanged.
    const stable = c && Object.is(c.value, value) ? c.value : value;
    cache.current = { state, select, value: stable };
    return stable;
  }, [store, select]);
  return useSyncExternalStore(
    useCallback((cb) => store.subscribe(() => cb()), [store]),
    getSnapshot,
    getSnapshot,
  );
}

export function useSyncStatus(engine: SyncEngine): SyncStatus {
  return useSyncExternalStore(
    useCallback((cb) => engine.subscribe(() => cb()), [engine]),
    () => engine.getStatus(),
    () => engine.getStatus(),
  );
}
