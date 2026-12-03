/**
 * Web preview of the phone app: the same full-song player as YouTubePlayer.tsx,
 * but straight in the page with YouTube's IFrame Player API (no WebView).
 * The page's own origin is the client identity here, as on any website.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { player, type VideoBridge } from './controller';

export const EMBED_ORIGIN = typeof window !== 'undefined' ? window.location.origin : 'https://app.lyrix.mobile';
export const MIN_PLAYER_SIZE = 200;

interface YTPlayer {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (el: HTMLElement, options: Record<string, unknown>) => YTPlayer;
}
type YTWindow = Window & { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void };

let api: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  const w = window as YTWindow;
  if (w.YT?.Player) return Promise.resolve(w.YT);
  api ??= new Promise((resolve, reject) => {
    w.onYouTubeIframeAPIReady = () => resolve(w.YT!);
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
      api = null;
      reject(new Error('iframe_api'));
    };
    document.head.appendChild(s);
  });
  return api;
}

export function YouTubePlayer({ videoId, style }: { videoId: string; style?: StyleProp<ViewStyle> }) {
  const host = useRef<unknown>(null);

  useEffect(() => {
    const el = host.current as HTMLElement | null;
    if (!el) return;
    const mount = document.createElement('div');
    el.appendChild(mount);
    const { startMs, autoplay } = player.takeVideoStart();
    let yt: YTPlayer | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let disposed = false;
    const now = () => (yt ? yt.getCurrentTime() * 1000 : 0);
    const dur = () => (yt ? (yt.getDuration() || 0) * 1000 : 0);
    const bridge: VideoBridge = {
      play: () => yt?.playVideo(),
      pause: () => yt?.pauseVideo(),
      seek: (ms) => yt?.seekTo(ms / 1000, true),
    };
    player.attachVideo(bridge);
    loadApi()
      .then((YT) => {
        if (disposed) return;
        yt = new YT.Player(mount, {
          host: 'https://www.youtube-nocookie.com',
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { playsinline: 1, rel: 0, iv_load_policy: 3, enablejsapi: 1, origin: EMBED_ORIGIN, autoplay: autoplay ? 1 : 0, start: Math.floor(startMs / 1000) },
          events: {
            onReady: () => {
              if (disposed) return;
              if (startMs > 1000) yt?.seekTo(startMs / 1000, true);
              if (autoplay) yt?.playVideo();
              player.onVideoReady(dur());
              timer = setInterval(() => {
                if (yt?.getPlayerState() === 1) player.onVideoTime(now(), true, dur());
              }, 250);
            },
            onStateChange: (e: { data: number }) => !disposed && player.onVideoState(e.data, now(), dur()),
            onError: (e: { data: number }) => !disposed && player.onVideoError(e.data),
          },
        });
      })
      .catch(() => !disposed && player.onVideoError(-1));
    return () => {
      disposed = true;
      if (timer) clearInterval(timer);
      player.detachVideo(bridge);
      try {
        yt?.destroy();
      } catch {
        // already gone
      }
      el.innerHTML = '';
    };
  }, [videoId]);

  return <View ref={host as never} style={[styles.frame, style]} testID="youtube-player" />;
}

const styles = StyleSheet.create({
  frame: { minWidth: MIN_PLAYER_SIZE, minHeight: MIN_PLAYER_SIZE, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' },
});
