import AsyncStorage from '@react-native-async-storage/async-storage';
import { BUILT_IN_YOUTUBE_API_KEY, createFetchHttpClient, LyrixCore, USER_AGENT, type HttpClient, type KeyValueStorage } from '@lyrix/shared';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Library + settings: AsyncStorage (files in the app sandbox). */
const asyncStorage: KeyValueStorage = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};

/** Auth session: iOS Keychain (readable after first unlock so background sync works). */
const keychain: KeyValueStorage = {
  getItem: (key) => SecureStore.getItemAsync(key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
  removeItem: (key) => SecureStore.deleteItemAsync(key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
};

/**
 * Native fetch sends a real User-Agent (LRCLIB asks clients to identify
 * themselves). Browsers forbid that header and custom headers would force a
 * CORS preflight, so the web preview sends none.
 */
const fetchClient = createFetchHttpClient();
const http: HttpClient = {
  getJson: (url, options = {}) =>
    fetchClient.getJson(url, {
      ...options,
      headers: Platform.OS === 'web' ? {} : { 'User-Agent': USER_AGENT, ...options.headers },
    }),
};

export const DEFAULT_SYNC_URL = process.env.EXPO_PUBLIC_LYRIX_SYNC_URL ?? '';

/** The one application core for the iPhone app (shared with Lyrix for Windows). */
export const core = new LyrixCore({
  storage: asyncStorage,
  secureStorage: Platform.OS === 'web' ? asyncStorage : keychain,
  http,
  defaultSettings: {
    syncServerUrl: DEFAULT_SYNC_URL,
    country: 'US',
  },
  builtInYouTubeApiKey: BUILT_IN_YOUTUBE_API_KEY,
});

/** Small persisted list of recent search queries (device-local, not synced). */
const RECENT_SEARCHES_KEY = 'lyrix.recentSearches.v1';
export const recentSearches = {
  async load(): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(RECENT_SEARCHES_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((q): q is string => typeof q === 'string').slice(0, 12) : [];
    } catch {
      return [];
    }
  },
  async save(list: string[]): Promise<void> {
    await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list.slice(0, 12)));
  },
};
