/**
 * Deep link that opens a song's lyrics:
 *
 *   lyrix://song?q=<artist and title>[&youtube=<YouTube or YouTube Music link or id>]
 *
 * Finds the song in the catalog, opens the lyrics player and, with `youtube`,
 * plays that video as the full song (no API key needed). Handy for sharing,
 * Shortcuts / Tasker, and the CI smoke tests.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '../src/components/Text';
import { showToast } from '../src/components/Toast';
import { core } from '../src/core';
import { player } from '../src/player/controller';
import { useAppTheme } from '../src/theme';

export default function SongLink() {
  const { q, youtube } = useLocalSearchParams<{ q?: string; youtube?: string }>();
  const { colors } = useAppTheme();

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      const term = typeof q === 'string' ? q.trim() : '';
      try {
        const [track] = term ? await core.music.search(term, { limit: 5, signal: controller.signal }) : [];
        if (controller.signal.aborted) return;
        if (!track) {
          showToast('Song not found', 'info');
          router.replace('/');
          return;
        }
        player.open(track);
        if (typeof youtube === 'string' && youtube) {
          try {
            player.useYouTubeLink(youtube);
          } catch {
            showToast('That is not a YouTube link', 'info');
          }
        }
        router.replace('/player');
      } catch {
        if (controller.signal.aborted) return;
        showToast('Couldn’t open that song', 'info');
        router.replace('/');
      }
    })();
    return () => controller.abort();
  }, [q, youtube]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.background }} testID="song-link">
      <Stack.Screen options={{ animation: 'fade' }} />
      <ActivityIndicator color={colors.accent} />
      <Text variant="footnote" tone="secondary">
        Opening song…
      </Text>
    </View>
  );
}
