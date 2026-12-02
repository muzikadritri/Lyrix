import { formatTotalDuration, getPlaylist, pluralize, type Track } from '@lyrix/shared';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { confirmAction, promptText, showActionSheet } from '../../../../src/components/ActionSheet';
import { Button } from '../../../../src/components/Button';
import { EmptyState } from '../../../../src/components/EmptyState';
import { Icon } from '../../../../src/components/Icon';
import { PlaylistArt } from '../../../../src/components/PlaylistArt';
import { useRipple } from '../../../../src/components/PressableScale';
import { SwipeToRemove } from '../../../../src/components/SwipeToRemove';
import { Text } from '../../../../src/components/Text';
import { showToast } from '../../../../src/components/Toast';
import { TrackRow } from '../../../../src/components/TrackRow';
import { core } from '../../../../src/core';
import { useBackHandler, useContentBottomInset, useLibrary, usePlayer } from '../../../../src/hooks';
import { openTrack, trackActions } from '../../../../src/lib/actions';
import { haptics } from '../../../../src/lib/haptics';
import { material } from '../../../../src/lib/platform';
import { useAppTheme } from '../../../../src/theme';

function ReorderControls({ index, count, onMove, onRemove }: { index: number; count: number; onMove: (to: number) => void; onRemove: () => void }) {
  const { colors } = useAppTheme();
  const ripple = useRipple({ borderless: true, radius: 18 });
  const btn = (icon: 'up' | 'down' | 'trash', label: string, onPress: () => void, disabled = false, color = colors.text) => (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={disabled}
      hitSlop={4}
      android_ripple={ripple}
      style={[styles.reorderBtn, { backgroundColor: colors.surfaceStrong, opacity: disabled ? 0.3 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name={icon} size={material ? 18 : 14} color={color} weight="semibold" />
    </Pressable>
  );
  return (
    <View style={styles.reorder}>
      {btn('up', 'Move up', () => onMove(index - 1), index === 0)}
      {btn('down', 'Move down', () => onMove(index + 1), index === count - 1)}
      {btn('trash', 'Remove from playlist', onRemove, false, colors.danger)}
    </View>
  );
}

export default function PlaylistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const playlist = useLibrary((s) => (id ? getPlaylist(s, id) : undefined));
  const currentId = usePlayer((s) => s.track?.id);
  const bottomInset = useContentBottomInset();
  const { colors } = useAppTheme();
  const [editing, setEditing] = useState(false);
  const actionRipple = useRipple({ borderless: true, radius: 20 });
  // Android back leaves edit mode before it leaves the playlist.
  useBackHandler(editing, () => {
    setEditing(false);
    return true;
  });

  if (!playlist) {
    return (
      <>
        <Stack.Screen options={{ title: 'Playlist', headerLargeTitle: false }} />
        <EmptyState icon="playlist" title="Playlist not found" message="It may have been deleted on another device." />
      </>
    );
  }

  const total = playlist.tracks.reduce((sum, t) => sum + (t.durationMs ?? 0), 0);
  const remove = (track: Track) => {
    core.removeFromPlaylist(playlist.id, track.id);
    showToast(`Removed from ${playlist.name}`, 'trash');
  };

  const menu = () =>
    showActionSheet({
      title: playlist.name,
      actions: [
        {
          label: 'Rename…',
          onPress: () =>
            promptText({
              title: 'Rename Playlist',
              defaultValue: playlist.name,
              confirmLabel: 'Rename',
              onSubmit: (name) => core.renamePlaylist(playlist.id, name),
            }),
        },
        {
          label: 'Edit Description…',
          onPress: () =>
            promptText({
              title: 'Description',
              defaultValue: playlist.description ?? '',
              confirmLabel: 'Save',
              onSubmit: (description) => core.renamePlaylist(playlist.id, playlist.name, description),
            }),
        },
        {
          label: 'Delete Playlist',
          destructive: true,
          onPress: () =>
            confirmAction({
              title: `Delete “${playlist.name}”?`,
              message: 'It will be removed from all your devices.',
              confirmLabel: 'Delete',
              destructive: true,
              onConfirm: () => {
                haptics.warning();
                core.deletePlaylist(playlist.id);
                router.back();
              },
            }),
        },
      ],
    });

  return (
    <>
      <Stack.Screen
        options={{
          title: playlist.name,
          headerLargeTitle: false,
          headerRight: () =>
            material ? (
              // Material top app bar actions: icon buttons.
              <View style={styles.mHeaderButtons}>
                {playlist.tracks.length > 1 && (
                  <Pressable
                    onPress={() => setEditing((e) => !e)}
                    android_ripple={actionRipple}
                    style={styles.mAction}
                    accessibilityRole="button"
                    accessibilityLabel={editing ? 'Done editing' : 'Edit playlist'}
                  >
                    <Icon name={editing ? 'check' : 'pencil'} size={24} color={editing ? colors.accent : colors.text} />
                  </Pressable>
                )}
                <Pressable onPress={menu} android_ripple={actionRipple} style={styles.mAction} accessibilityRole="button" accessibilityLabel="Playlist actions">
                  <Icon name="more" size={24} color={colors.text} />
                </Pressable>
              </View>
            ) : (
              <View style={styles.headerButtons}>
                {playlist.tracks.length > 1 && (
                  <Pressable onPress={() => setEditing((e) => !e)} hitSlop={8} accessibilityRole="button">
                    <Text variant="body" weight={editing ? '600' : '400'} tone="accent">
                      {editing ? 'Done' : 'Edit'}
                    </Text>
                  </Pressable>
                )}
                <Pressable onPress={menu} hitSlop={8} accessibilityRole="button" accessibilityLabel="Playlist actions">
                  <Icon name="more" size={22} color={colors.accent} />
                </Pressable>
              </View>
            ),
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: bottomInset }}>
        <Animated.View entering={FadeIn.duration(220)} style={styles.hero}>
          <PlaylistArt playlist={playlist} size={196} radius={22} />
          <Text variant="title1" align="center" style={styles.name} numberOfLines={2}>
            {playlist.name}
          </Text>
          {playlist.description ? (
            <Text variant="subhead" tone="secondary" align="center" style={styles.desc}>
              {playlist.description}
            </Text>
          ) : null}
          <Text variant="footnote" tone="tertiary" style={styles.meta}>
            {pluralize(playlist.tracks.length, 'song')}
            {total > 0 ? ` · ${formatTotalDuration(total)}` : ''}
          </Text>
          <View style={styles.actions}>
            <Button
              title="Open First"
              icon="quote"
              disabled={playlist.tracks.length === 0}
              onPress={() => playlist.tracks[0] && openTrack(playlist.tracks[0])}
              style={styles.actionBtn}
            />
            <Button title="Add Songs" icon="plus" variant="secondary" onPress={() => router.navigate('/search')} style={styles.actionBtn} />
          </View>
        </Animated.View>

        {playlist.tracks.length === 0 ? (
          <EmptyState icon="notes" title="This playlist is empty" message="Use “Add to Playlist” from any song’s menu or lyrics screen." />
        ) : (
          playlist.tracks.map((t, i) => (
            <Animated.View key={t.id} layout={LinearTransition.springify().damping(24)}>
              {editing ? (
                <TrackRow
                  track={t}
                  onPress={openTrack}
                  showSeparator={i < playlist.tracks.length - 1}
                  trailing={
                    <ReorderControls
                      index={i}
                      count={playlist.tracks.length}
                      onMove={(to) => core.movePlaylistTrack(playlist.id, i, to)}
                      onRemove={() => remove(t)}
                    />
                  }
                />
              ) : (
                <SwipeToRemove onRemove={() => remove(t)}>
                  <TrackRow
                    track={t}
                    onPress={openTrack}
                    onMore={trackActions}
                    active={t.id === currentId}
                    showSeparator={i < playlist.tracks.length - 1}
                  />
                </SwipeToRemove>
              )}
            </Animated.View>
          ))
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  headerButtons: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  mHeaderButtons: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mAction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  hero: { alignItems: 'center', paddingHorizontal: 24, paddingTop: 12, paddingBottom: 18 },
  name: { marginTop: 16 },
  desc: { marginTop: 4, maxWidth: 320 },
  meta: { marginTop: 6 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 18, alignSelf: 'stretch' },
  actionBtn: { flex: 1 },
  reorder: { flexDirection: 'row', gap: 6, marginLeft: 8 },
  reorderBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
