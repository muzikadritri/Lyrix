import { playlistsList, type Track } from '@lyrix/shared';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Share } from 'react-native';
import { showActionSheet, promptText } from '../components/ActionSheet';
import { showToast } from '../components/Toast';
import { core } from '../core';
import { player } from '../player/controller';
import { haptics } from './haptics';

/** Make `track` current and present the lyrics sheet. */
export function openTrack(track: Track) {
  haptics.tap();
  player.open(track);
  router.push('/player');
}

export function toggleFavorite(track: Track) {
  const fav = core.toggleFavorite(track);
  if (fav) {
    haptics.success();
    showToast('Added to Favorites', 'heartFill');
  } else {
    haptics.tap();
    showToast('Removed from Favorites', 'heart');
  }
}

export function createPlaylistWith(track?: Track) {
  promptText({
    title: 'New Playlist',
    message: track ? `“${track.title}” will be added to it.` : 'Give your playlist a name.',
    confirmLabel: 'Create',
    onSubmit: (name) => {
      const p = core.createPlaylist(name, track ? [track] : []);
      haptics.success();
      showToast(track ? `Added to ${p.name}` : `Created ${p.name}`, 'playlist');
    },
  });
}

export function addToPlaylist(track: Track) {
  const playlists = playlistsList(core.library.getState());
  showActionSheet({
    title: 'Add to Playlist',
    message: `${track.title} · ${track.artist}`,
    actions: [
      { label: 'New Playlist…', onPress: () => createPlaylistWith(track) },
      ...playlists.slice(0, 12).map((p) => ({
        label: p.name,
        onPress: () => {
          const added = core.addToPlaylist(p.id, track);
          if (added) haptics.success();
          showToast(added ? `Added to ${p.name}` : `Already in ${p.name}`, added ? 'check' : 'info');
        },
      })),
    ],
  });
}

export async function shareTrack(track: Track, lyricsExcerpt?: string) {
  const lines = [`${track.title} — ${track.artist}`];
  if (lyricsExcerpt) lines.push('', lyricsExcerpt);
  if (track.storeUrl) lines.push('', track.storeUrl);
  try {
    await Share.share({ message: lines.join('\n') });
  } catch {
    // dismissed
  }
}

export async function copyText(text: string, toast = 'Copied') {
  await Clipboard.setStringAsync(text);
  haptics.success();
  showToast(toast, 'copy');
}

/** The "…" menu for a track row. */
export function trackActions(track: Track) {
  const fav = core.isFavorite(track.id);
  showActionSheet({
    title: track.title,
    message: track.artist,
    actions: [
      { label: 'Show Lyrics', onPress: () => openTrack(track) },
      { label: fav ? 'Remove from Favorites' : 'Add to Favorites', onPress: () => toggleFavorite(track) },
      { label: 'Add to Playlist…', onPress: () => addToPlaylist(track) },
      { label: 'Share Song…', onPress: () => void shareTrack(track) },
    ],
  });
}
