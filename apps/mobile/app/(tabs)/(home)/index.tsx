import { favoritesList, greeting, initials, type Track } from '@lyrix/shared';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ArtworkCard } from '../../../src/components/ArtworkCard';
import { Button } from '../../../src/components/Button';
import { EmptyState } from '../../../src/components/EmptyState';
import { Icon } from '../../../src/components/Icon';
import { useRipple } from '../../../src/components/PressableScale';
import { SectionHeader } from '../../../src/components/SectionHeader';
import { Skeleton, TrackRowSkeleton } from '../../../src/components/Skeleton';
import { Text } from '../../../src/components/Text';
import { TrackRow } from '../../../src/components/TrackRow';
import { core } from '../../../src/core';
import { useContentBottomInset, useLibrary, usePlayer, useSession, useSettings } from '../../../src/hooks';
import { openTrack, trackActions } from '../../../src/lib/actions';
import { material } from '../../../src/lib/platform';
import { useAppTheme } from '../../../src/theme';

type ChartState = { status: 'loading' } | { status: 'ready'; tracks: Track[] } | { status: 'error'; message: string };

function AccountButton() {
  const session = useSession();
  const { colors } = useAppTheme();
  const ripple = useRipple({ borderless: true, radius: 22 });
  return (
    <Pressable
      onPress={() => router.push('/account')}
      hitSlop={10}
      android_ripple={ripple}
      style={material ? styles.mAccount : undefined}
      accessibilityRole="button"
      accessibilityLabel={session ? `Account: ${session.user.displayName}` : 'Sign in'}
      testID="account-button"
    >
      {session ? (
        <View style={[styles.avatar, { backgroundColor: colors.accent }]}>
          <Text variant="caption" weight="700" tone="onAccent">
            {initials(session.user.displayName)}
          </Text>
        </View>
      ) : (
        <Icon name="person" size={material ? 28 : 26} color={colors.accent} />
      )}
    </Pressable>
  );
}

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const country = useSettings().country;
  const recents = useLibrary((s) => s.recents);
  const favorites = useLibrary(favoritesList);
  const currentId = usePlayer((s) => s.track?.id);
  const bottomInset = useContentBottomInset();
  const { colors } = useAppTheme();
  const [chart, setChart] = useState<ChartState>({ status: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const abort = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const tracks = await core.music.topSongs({ limit: 25, signal: controller.signal });
      if (!controller.signal.aborted) setChart({ status: 'ready', tracks });
    } catch (err) {
      if (!controller.signal.aborted) {
        setChart({ status: 'error', message: err instanceof Error && /network|timeout/i.test(err.message) ? 'You appear to be offline.' : 'Charts are unavailable right now.' });
      }
    }
  }, []);

  useEffect(() => {
    setChart({ status: 'loading' });
    void load();
    return () => abort.current?.abort();
  }, [load, country]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), core.syncNow()]);
    setRefreshing(false);
  };

  const heroSize = Math.min(220, Math.round(width * 0.5));
  const smallSize = Math.min(150, Math.round(width * 0.34));
  const tracks = chart.status === 'ready' ? chart.tracks : [];

  return (
    <>
      <Stack.Screen options={{ title: greeting(), headerRight: () => <AccountButton /> }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: bottomInset }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            // Android's pull-to-refresh disc, in Ember on a raised surface.
            {...(material ? { colors: [colors.accent], progressBackgroundColor: colors.raised } : null)}
          />
        }
        testID="home-scroll"
      >
        {recents.length > 0 && (
          <Animated.View entering={FadeIn.duration(240)}>
            <SectionHeader title="Jump Back In" subtitle="Recently opened lyrics" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
              {recents.slice(0, 12).map((r) => (
                <ArtworkCard key={r.track.id} track={r.track} size={smallSize} onPress={openTrack} onLongPress={trackActions} />
              ))}
            </ScrollView>
          </Animated.View>
        )}

        <SectionHeader title="Top Songs" subtitle={`Most played on Apple Music · ${country.toUpperCase()}`} />
        {chart.status === 'loading' && (
          <View>
            <View style={styles.shelf}>
              {[0, 1].map((i) => (
                <View key={i} style={{ width: heroSize }}>
                  <Skeleton style={{ width: heroSize, height: heroSize, borderRadius: 18 }} />
                  <Skeleton style={styles.skelTitle} />
                  <Skeleton style={styles.skelSub} />
                </View>
              ))}
            </View>
            <View style={styles.listGap}>
              <TrackRowSkeleton count={5} />
            </View>
          </View>
        )}
        {chart.status === 'error' && (
          <EmptyState
            icon="cloudOff"
            title="Couldn't load charts"
            message={chart.message}
            action={<Button title="Try Again" icon="refresh" size="small" variant="secondary" onPress={() => { setChart({ status: 'loading' }); void load(); }} />}
          />
        )}
        {chart.status === 'ready' && tracks.length > 0 && (
          <Animated.View entering={FadeIn.duration(260)}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={heroSize + 14}
              contentContainerStyle={styles.shelf}
            >
              {tracks.slice(0, 8).map((t, i) => (
                <ArtworkCard key={t.id} track={t} size={heroSize} rank={i + 1} onPress={openTrack} onLongPress={trackActions} />
              ))}
            </ScrollView>
            {tracks.length > 8 && (
              <>
                <SectionHeader title="Charts" subtitle="Keep scrolling the top 25" />
                {tracks.slice(8).map((t, i, arr) => (
                  <TrackRow
                    key={t.id}
                    track={t}
                    rank={i + 9}
                    onPress={openTrack}
                    onMore={trackActions}
                    active={t.id === currentId}
                    showSeparator={i < arr.length - 1}
                  />
                ))}
              </>
            )}
          </Animated.View>
        )}

        {favorites.length > 0 && (
          <>
            <SectionHeader title="Your Favorites" actionLabel="See All" onAction={() => router.navigate('/library')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf}>
              {favorites.slice(0, 12).map((f) => (
                <ArtworkCard key={f.id} track={f.track} size={smallSize} onPress={openTrack} onLongPress={trackActions} />
              ))}
            </ScrollView>
          </>
        )}

        <Text variant="caption" tone="tertiary" align="center" style={styles.attribution}>
          Charts, artwork and previews from Apple Music. Lyrics from LRCLIB.
        </Text>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  shelf: { paddingHorizontal: 20, gap: 14, flexDirection: 'row' },
  listGap: { marginTop: 18 },
  skelTitle: { height: 14, width: '70%', marginTop: 10 },
  skelSub: { height: 12, width: '45%', marginTop: 6 },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  attribution: { marginTop: 32, marginHorizontal: 32 },
  mAccount: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
