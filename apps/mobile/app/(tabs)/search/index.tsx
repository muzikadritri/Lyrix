import type { Track } from '@lyrix/shared';
import { Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { EmptyState } from '../../../src/components/EmptyState';
import { Icon } from '../../../src/components/Icon';
import { TrackRowSkeleton } from '../../../src/components/Skeleton';
import { Text } from '../../../src/components/Text';
import { TrackRow } from '../../../src/components/TrackRow';
import { core, recentSearches } from '../../../src/core';
import { useContentBottomInset, usePlayer } from '../../../src/hooks';
import { openTrack, trackActions } from '../../../src/lib/actions';
import { haptics } from '../../../src/lib/haptics';
import { textStyle, useAppTheme } from '../../../src/theme';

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

  const header = !nativeSearch ? (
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

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Search',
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
      {showRecent ? (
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
                <View style={styles.recentHeader}>
                  <Text variant="title3">Recent Searches</Text>
                  <Pressable
                    onPress={() => {
                      haptics.tap();
                      setRecent([]);
                      void recentSearches.save([]);
                    }}
                    hitSlop={10}
                    accessibilityRole="button"
                  >
                    <Text variant="callout" tone="accent">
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
          renderItem={({ item, index }) => (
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
          )}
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
                  <Text variant="footnote" tone="secondary" style={styles.count}>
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
});
