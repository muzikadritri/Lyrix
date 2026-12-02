import { createStore } from '@lyrix/shared';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library'; tab?: 'favorites' | 'playlists' }
  | { name: 'playlist'; id: string }
  | { name: 'settings' }
  | { name: 'account' };

interface NavState {
  stack: Route[];
  index: number;
  /** +1 when moving forward, -1 when going back (drives page transitions). */
  direction: 1 | -1;
}

export const navStore = createStore<NavState>({ stack: [{ name: 'home' }], index: 0, direction: 1 });

function same(a: Route, b: Route): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export const nav = {
  current(): Route {
    const s = navStore.getState();
    return s.stack[s.index]!;
  },
  push(route: Route) {
    navStore.setState((s) => {
      if (same(s.stack[s.index]!, route)) return s;
      const stack = [...s.stack.slice(0, s.index + 1), route].slice(-60);
      return { stack, index: stack.length - 1, direction: 1 };
    });
  },
  replace(route: Route) {
    navStore.setState((s) => {
      const stack = [...s.stack];
      stack[s.index] = route;
      return { ...s, stack };
    });
  },
  back() {
    navStore.setState((s) => (s.index > 0 ? { ...s, index: s.index - 1, direction: -1 } : s));
  },
  forward() {
    navStore.setState((s) => (s.index < s.stack.length - 1 ? { ...s, index: s.index + 1, direction: 1 } : s));
  },
  canBack: () => navStore.getState().index > 0,
  canForward: () => {
    const s = navStore.getState();
    return s.index < s.stack.length - 1;
  },
};

export function routeKey(r: Route): string {
  return r.name === 'playlist' ? `playlist:${r.id}` : r.name;
}

/* Search query lives outside the history so typing doesn't create entries. */
export const searchStore = createStore<{ query: string; focusToken: number }>({ query: '', focusToken: 0 });

export function focusSearch() {
  searchStore.setState((s) => ({ ...s, focusToken: s.focusToken + 1 }));
}

const RECENT_KEY = 'lyrix.recent-searches';
export function recentSearches(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 8) : [];
  } catch {
    return [];
  }
}
export function rememberSearch(q: string) {
  const query = q.trim();
  if (query.length < 2) return;
  try {
    const next = [query, ...recentSearches().filter((x) => x.toLowerCase() !== query.toLowerCase())].slice(0, 8);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // storage unavailable — not important
  }
}
export function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_KEY);
  } catch {
    // ignore
  }
}
