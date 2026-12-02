import { favoritesList, formatTotalDuration, playlistsList, pluralize, type Playlist } from '@lyrix/shared';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { Button } from '../../../src/components/Button';
import { EmptyState } from '../../../src/components/EmptyState';
import { Glass } from '../../../src/components/Glass';
import { Icon } from '../../../src/components/Icon';
import { PlaylistArt } from '../../../src/components/PlaylistArt';
import { PressableScale, useRipple } from '../../../src/components/PressableScale';
import { SegmentedControl } from '../../../src/components/SegmentedControl';
import { SwipeToRemove } from '../../../src/components/SwipeToRemove';
import { Text } from '../../../src/components/Text';
import { TrackRow } from '../../../src/components/TrackRow';
import { core } from '../../../src/core';
import { useContentBottomInset, useLibrary, usePlayer, useSession } from '../../../src/hooks';
import { createPlaylistWith, openTrack, trackActions } from '../../../src/lib/actions';
import { haptics } from '../../../src/lib/haptics';
import { material } from '../../../src/lib/platform';
import { useAppTheme } from '../../../src/theme';

type Segment = 'favorites' | 'playlists';

function PlaylistCard({ playlist, size }: { playlist: Playlist; size: number }) {
  const total = playlist.tracks.reduce((sum, t) => sum + (t.durationMs ?? 0), 0);
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/library/playlist/[id]', params: { id: playlist.id } })}
      style={{ width: size }}
      accessibilityRole="button"
      accessibilityLabel={`${playlist.name}, ${pluralize(playlist.tracks.length, 'song')}`}
      testID={`playlist-${playlist.id}`}
    >
      <PlaylistArt playlist={playlist} size={size} />
      <Text variant="callout" weight="600" numberOfLines={1} style={styles.cardTitle}>
        {playlist.name}
      </Text>
      <Text variant="footnote" tone="secondary" numberOfLines={1}>
        {pluralize(playlist.tracks.length, 'song')}
        {total > 0 ? ` · ${formatTotalDuration(total)}` : ''}
      </Text>
    </PressableScale>
  );
}

function NewPlaylistCard({ size }: { size: number }) {
  const { colors } = useAppTheme();
  return (
    <PressableScale onPress={() => createPlaylistWith()} style={{ width: size }} accessibilityRole="button" testID="new-playlist">
      <View style={[styles.newCard, { width: size, height: size, borderColor: colors.borderStrong, backgroundColor: colors.surface }]}>
        <View style={[styles.newBadge, { backgroundColor: colors.accentMuted }]}>
          <Icon name="plus" size={22} color={colors.accent} weight="semibold" />
        </View>
      </View>
      <Text variant="callout" weight="600" style={styles.cardTitle}>
        New Playlist
      </Text>
      <Text variant="footnote" tone="secondary">
        Synced everywhere
      </Text>
    </PressableScale>
  );
}

function SyncNudge() {
  const { colors } = useAppTheme();
  const ripple = useRipple();
  if (material) {
    // A tonal card; the ripple lives inside it so it is clipped to the corners.
    return (
      <Glass radius={24} style={styles.nudgeWrap}>
        <Pressable onPress={() => router.push('/account')} android_ripple={ripple} accessibilityRole="button" style={styles.nudge}>
          <View style={[styles.nudgeIcon, styles.mNudgeIcon, { backgroundColor: colors.accentContainer }]}>
            <Icon name="sync" size={22} color={colors.onAccentContainer} />
          </View>
          <View style={styles.flex}>
            <Text variant="body" weight="500">
              Keep your library in sync
            </Text>
            <Text variant="subhead" tone="secondary">
              Sign in to share favorites and playlists with Lyrix for Windows.
            </Text>
          </View>
        </Pressable>
      </Glass>
    );
  }
  return (
    <Pressable onPress={() => router.push('/account')} accessibilityRole="button" style={styles.nudgeWrap}>
      <Glass radius={18} style={styles.nudge}>
        <View style={[styles.nudgeIcon, { backgroundColor: colors.accentMuted }]}>
          <Icon name="sync" size={17} color={colors.accent} weight="semibold" />
        </View>
        <View style={styles.flex}>
          <Text variant="callout" weight="600">
            Keep your library in sync
          </Text>
          <Text variant="footnote" tone="secondary">
            Sign in to share favorites and playlists with Lyrix for Windows.
          </Text>
        </View>
        <Icon name="chevronRight" size={13} color={colors.textTertiary} weight="semibold" />
      </Glass>
    </Pressable>
  );
}

export default function LibraryScreen() {
  const { width } = useWindowDimensions();
  const [segment, setSegment] = useState<Segment>('favorites');
  const favorites = useLibrary(favoritesList);
  const playlists = useLibrary(playlistsList);
  const session = useSession();
  const currentId = usePlayer((s) => s.track?.id);
  const bottomInset = useContentBottomInset();
  const { colors } = useAppTheme();
  const cardSize = Math.floor((width - 20 * 2 - 16) / 2);
  const actionRipple = useRipple({ borderless: true, radius: 20 });

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Library',
          headerRight: () => (
            <Pressable
              onPress={() => {
                haptics.tap();
                createPlaylistWith();
              }}
              hitSlop={10}
              android_ripple={actionRipple}
              style={material ? styles.mAction : undefined}
              accessibilityRole="button"
              accessibilityLabel="New playlist"
            >
              <Icon name="plus" size={material ? 24 : 22} color={material ? colors.text : colors.accent} weight="semibold" />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: bottomInset }} testID="library-scroll">
        {!session && (favorites.length > 0 || playlists.length > 0) ? <SyncNudge /> : null}
        <SegmentedControl
          options={[
            { value: 'favorites', label: `Favorites${favorites.length ? ` (${favorites.length})` : ''}` },
            { value: 'playlists', label: `Playlists${playlists.length ? ` (${playlists.length})` : ''}` },
          ]}
          value={segment}
          onChange={setSegment}
          style={styles.segment}
        />

        {segment === 'favorites' ? (
          favorites.length === 0 ? (
            <EmptyState
              icon="heart"
              title="No favorites yet"
              message="Tap the heart on any song’s lyrics to keep it here. Favorites sync to your other devices."
              action={<Button title="Find Songs" icon="search" size="small" variant="secondary" onPress={() => router.navigate('/search')} />}
            />
          ) : (
            <Animated.View entering={FadeIn.duration(200)}>
              {favorites.map((f, i) => (
                <Animated.View key={f.id} layout={LinearTransition.springify().damping(24)}>
                  <SwipeToRemove label="Unfavorite" onRemove={() => core.toggleFavorite(f.track)}>
                    <TrackRow
                      track={f.track}
                      onPress={openTrack}
                      onMore={trackActions}
                      active={f.id === currentId}
                      showSeparator={i < favorites.length - 1}
                    />
                  </SwipeToRemove>
                </Animated.View>
              ))}
            </Animated.View>
          )
        ) : (
          <Animated.View entering={FadeIn.duration(200)} style={styles.grid}>
            <NewPlaylistCard size={cardSize} />
            {playlists.map((p) => (
              <PlaylistCard key={p.id} playlist={p} size={cardSize} />
            ))}
          </Animated.View>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  segment: { marginHorizontal: 20, marginTop: 8, marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, gap: 16, rowGap: 22, marginTop: 6 },
  cardTitle: { marginTop: 9 },
  newCard: { borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  newBadge: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  nudgeWrap: { marginHorizontal: 16, marginTop: 6, marginBottom: 10 },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  nudgeIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  mNudgeIcon: { width: 40, height: 40, borderRadius: 20 },
  mAction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
