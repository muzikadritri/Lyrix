import { MUSIC_SERVICES, musicServices, playlistsList, serviceUrl, type MusicService, type Track } from '@lyrix/shared';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Linking, Share } from 'react-native';
import { showActionSheet, promptText, type SheetAction } from '../components/ActionSheet';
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

/**
 * Opens the song in Spotify, YouTube Music, YouTube or Apple Music: the app
 * when it is installed (universal / app links), otherwise the website.
 */
export function openInService(service: MusicService, track: Track) {
  haptics.tap();
  const url = serviceUrl(service, track, { youtubeId: core.youtubeMatchFor(track.id)?.videoId ?? null });
  Linking.openURL(url).catch(() => void WebBrowser.openBrowserAsync(url).catch(() => undefined));
}

/** "Open in <preferred app>" plus "Open in Another App…". */
export function openInActions(track: Track): SheetAction[] {
  const preferred = core.settings.getState().openIn;
  return [
    { label: `Open in ${musicServices[preferred].name}`, onPress: () => openInService(preferred, track) },
    {
      label: 'Open in Another App…',
      onPress: () =>
        showActionSheet({
          title: 'Open in',
          message: `${track.title} · ${track.artist}`,
          actions: MUSIC_SERVICES.filter((s) => s !== preferred).map((s) => ({
            label: musicServices[s].name,
            onPress: () => openInService(s, track),
          })),
        }),
    },
  ];
}

/** Plays a pasted YouTube / YouTube Music link as the current song's full version (no API key needed). */
export function askYouTubeLink() {
  promptText({
    title: 'Use a YouTube Link',
    message: 'Paste a YouTube or YouTube Music link for this song. It plays in full here, with the lyrics in sync.',
    confirmLabel: 'Play',
    onSubmit: (value) => {
      try {
        player.useYouTubeLink(value);
        haptics.success();
      } catch (err) {
        haptics.error();
        showToast(err instanceof Error ? err.message : 'That is not a YouTube link', 'info');
      }
    },
  });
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
      ...openInActions(track),
      { label: 'Share Song…', onPress: () => void shareTrack(track) },
    ],
  });
}
