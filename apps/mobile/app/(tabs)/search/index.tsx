import type { Track } from '@lyrix/shared';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState } from '../../../src/components/EmptyState';
import { Icon } from '../../../src/components/Icon';
import { useRipple } from '../../../src/components/PressableScale';
import { TrackRowSkeleton } from '../../../src/components/Skeleton';
import { Text } from '../../../src/components/Text';
import { TrackRow } from '../../../src/components/TrackRow';
import { core, recentSearches } from '../../../src/core';
import { useBackHandler, useContentBottomInset, usePlayer } from '../../../src/hooks';
import { openTrack, trackActions } from '../../../src/lib/actions';
import { haptics } from '../../../src/lib/haptics';
import { material } from '../../../src/lib/platform';
import { textStyle, useAppTheme } from '../../../src/theme';

/**
 * Material 3 search bar, pinned above the results (the screen has no app bar):
 * a 56dp pill with a leading search icon and a clear button once there is text.
 */
function MaterialSearchBar({ query, onChange, onSubmit }: { query: string; onChange: (q: string) => void; onSubmit: () => void }) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const ripple = useRipple({ borderless: true, radius: 20 });
  return (
    <View style={[styles.mBarWrap, { paddingTop: insets.top + 8, backgroundColor: colors.background }]}>
      <View style={[styles.mBar, { backgroundColor: colors.containerHigh }]}>
        <Icon name="search" size={24} color={colors.textSecondary} />
        <TextInput
          value={query}
          onChangeText={onChange}
          placeholder="Search songs, artists or lyrics"
          placeholderTextColor={colors.textSecondary}
          style={[textStyle('body'), styles.input, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          onSubmitEditing={onSubmit}
          cursorColor={colors.accent}
          selectionHandleColor={colors.accent}
          selectionColor={colors.accentContainer}
          testID="search-input"
          accessibilityLabel="Search"
        />
        {query ? (
          <Pressable
            onPress={() => onChange('')}
            android_ripple={ripple}
            style={styles.mClear}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <Icon name="close" size={24} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

type Results = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; tracks: Track[] } | { status: 'error'; message: string };

export default function SearchScreen() {
  const { colors } = useAppTheme();
  const bottomInset = useContentBottomInset();
  const currentId = usePlayer((s) => s.track?.id);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Results>({ status: 'idle' });
  const [recent, setRecent] = useState<string[]>([]);
  const abort = useRef<AbortController | null>(null);
  const nativeSearch = Platform.OS === 'ios';
  const ripple = useRipple();
  const textRipple = useRipple({ borderless: false });

  // Android back clears the search before it leaves the tab.
  useBackHandler(query.length > 0, () => {
    setQuery('');
    return true;
  });

  useEffect(() => {
    void recentSearches.load().then(setRecent);
  }, []);

  const remember = useCallback((q: string) => {
    const term = q.trim();
    if (term.length < 2) return;
    setRecent((prev) => {
      const next = [term, ...prev.filter((p) => p.toLowerCase() !== term.toLowerCase())].slice(0, 12);
      void recentSearches.save(next);
      return next;
    });
  }, []);

  // Debounced search as you type.
  useEffect(() => {
    const term = query.trim();
    abort.current?.abort();
    if (!term) {
      setResults({ status: 'idle' });
      return;
    }
    setResults((r) => (r.status === 'ready' ? r : { status: 'loading' }));
    const controller = new AbortController();
    abort.current = controller;
    const timer = setTimeout(async () => {
      try {
        const tracks = await core.music.search(term, { limit: 40, signal: controller.signal });
        if (!controller.signal.aborted) setResults({ status: 'ready', tracks });
      } catch (err) {
        if (!controller.signal.aborted) {
          setResults({
            status: 'error',
            message: err instanceof Error && /network|timeout/i.test(err.message) ? 'You appear to be offline.' : 'Search is unavailable right now.',
          });
        }
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const open = useCallback(
    (track: Track) => {
      remember(query);
      Keyboard.dismiss();
      openTrack(track);
    },
    [query, remember],
  );

  const header = !nativeSearch && !material ? (
    <View style={styles.fieldWrap}>
      <View style={[styles.field, { backgroundColor: colors.surfaceStrong }]}>
        <Icon name="search" size={17} color={colors.textTertiary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Songs, artists or lyrics"
          placeholderTextColor={colors.textTertiary}
          style={[textStyle('body'), styles.input, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          onSubmitEditing={() => remember(query)}
          testID="search-input"
          accessibilityLabel="Search"
        />
      </View>
    </View>
  ) : null;

  const showRecent = results.status === 'idle';

  const list = showRecent ? (
    <FlatList
      data={recent}
      keyExtractor={(item) => item}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: bottomInset }}
      ListHeaderComponent={
        <>
          {header}
          {recent.length > 0 ? (
            <View style={[styles.recentHeader, material && styles.mRecentHeader]}>
              <Text variant="title3" weight={material ? '500' : undefined}>
                Recent Searches
              </Text>
              <Pressable
                onPress={() => {
                  haptics.tap();
                  setRecent([]);
                  void recentSearches.save([]);
                }}
                hitSlop={10}
                android_ripple={textRipple}
                style={material ? styles.mTextButton : undefined}
                accessibilityRole="button"
              >
                <Text variant={material ? 'subhead' : 'callout'} tone="accent" weight={material ? '600' : undefined}>
                  Clear
                </Text>
              </Pressable>
            </View>
          ) : (
            <EmptyState
              icon="quote"
              title="Find any song’s lyrics"
              message="Search by title or artist. Open a song to follow its lyrics line by line."
            />
          )}
        </>
      }
      renderItem={({ item, index }) =>
        material ? (
          <Pressable
            onPress={() => setQuery(item)}
            android_ripple={ripple}
            style={styles.mRecentRow}
            accessibilityRole="button"
            accessibilityLabel={`Search for ${item}`}
          >
            <Icon name="history" size={24} color={colors.textSecondary} />
            <Text variant="body" numberOfLines={1} style={styles.flex}>
              {item}
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setQuery(item)}
            style={({ pressed }) => [styles.recentRow, pressed && { backgroundColor: colors.surfaceHover }]}
            accessibilityRole="button"
            accessibilityLabel={`Search for ${item}`}
          >
            <Icon name="history" size={17} color={colors.textTertiary} />
            <Text
              variant="body"
              numberOfLines={1}
              style={[styles.recentText, index < recent.length - 1 && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }]}
            >
              {item}
            </Text>
          </Pressable>
        )
      }
    />
  ) : (
    <FlatList
      data={results.status === 'ready' ? results.tracks : []}
      keyExtractor={(t) => t.id}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: bottomInset }}
      testID="search-results"
      ListHeaderComponent={
        <>
          {header}
          {results.status === 'ready' && results.tracks.length > 0 ? (
            <Animated.View entering={FadeIn.duration(160)}>
              <Text variant="footnote" tone="secondary" style={[styles.count, material && styles.mCount]}>
                {results.tracks.length} {results.tracks.length === 1 ? 'song' : 'songs'}
              </Text>
            </Animated.View>
          ) : null}
          {results.status === 'loading' && <TrackRowSkeleton count={7} />}
        </>
      }
      ListEmptyComponent={
        results.status === 'ready' ? (
          <EmptyState icon="search" title="No results" message={`Nothing matched “${query.trim()}”. Check the spelling or try the artist’s name.`} />
        ) : results.status === 'error' ? (
          <EmptyState icon="cloudOff" title="Search failed" message={results.message} />
        ) : undefined
      }
      renderItem={({ item, index }) => (
        <TrackRow
          track={item}
          onPress={open}
          onMore={trackActions}
          active={item.id === currentId}
          showSeparator={results.status === 'ready' && index < results.tracks.length - 1}
        />
      )}
    />
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Search',
          // Material: the search bar replaces the app bar (see MaterialSearchBar).
          ...(material ? { headerShown: false } : null),
          headerSearchBarOptions: nativeSearch
            ? {
                placeholder: 'Songs, artists or lyrics',
                hideWhenScrolling: false,
                autoCapitalize: 'none',
                tintColor: colors.accent,
                onChangeText: (e) => setQuery(e.nativeEvent.text),
                onSearchButtonPress: (e) => remember(e.nativeEvent.text),
                onCancelButtonPress: () => setQuery(''),
              }
            : undefined,
        }}
      />
      {material ? (
        // The bar stays mounted outside the lists, so typing never loses focus
        // when the recent-searches list swaps for the results.
        <View style={styles.flex}>
          <MaterialSearchBar query={query} onChange={setQuery} onSubmit={() => remember(query)} />
          {list}
        </View>
      ) : (
        list
      )}
    </>
  );
}

const styles = StyleSheet.create({
  fieldWrap: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, borderRadius: 12, paddingHorizontal: 10 },
  input: { flex: 1, paddingVertical: 0, outlineStyle: 'none' } as never,
  recentHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 14, marginBottom: 6 },
  recentRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, gap: 12 },
  recentText: { flex: 1, paddingVertical: 13, paddingRight: 20 },
  count: { paddingHorizontal: 20, marginTop: 6, marginBottom: 4 },
  flex: { flex: 1 },
  // Material
  mBarWrap: { paddingHorizontal: 16, paddingBottom: 8 },
  mBar: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 56, borderRadius: 28, paddingLeft: 16, paddingRight: 4, overflow: 'hidden' },
  mClear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  mRecentHeader: { paddingLeft: 16, paddingRight: 8, marginTop: 8 },
  mTextButton: { height: 40, paddingHorizontal: 12, borderRadius: 20, overflow: 'hidden', justifyContent: 'center' },
  mRecentRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 56, paddingHorizontal: 16 },
  mCount: { paddingHorizontal: 16 },
});
