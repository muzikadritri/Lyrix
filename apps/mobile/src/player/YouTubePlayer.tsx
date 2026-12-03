/**
 * Full-length playback through YouTube's official IFrame Player API, inside a
 * WebView.
 *
 * Rules this component keeps (YouTube API Terms / Required Minimum Functionality):
 *  - only the official embedded player: audio is never downloaded or extracted
 *  - the player is visible (at least 200×200 points) whenever it plays; it pauses
 *    when the app goes to the background and stops when the player screen closes
 *  - no ad blocking: YouTube's player shows whatever YouTube serves
 *  - the app identifies itself: the page is loaded with the app ID as its base
 *    URL (https://app.lyrix.mobile), so YouTube receives it as the HTTP Referer
 *    ("Embedded Player API Client Identity"; without it the player fails with
 *    error 153)
 */
import * as Application from 'expo-application';
import { useEffect, useRef } from 'react';
import { AppState, Linking, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { player, type VideoBridge } from './controller';

/** https://<bundle ID / application ID>: the client identity YouTube asks embedding apps to send. */
export const EMBED_ORIGIN = `https://${(Application.applicationId ?? 'app.lyrix.mobile').toLowerCase()}`;

/** Smallest player YouTube allows (points). */
export const MIN_PLAYER_SIZE = 200;

interface Message {
  type: 'ready' | 'time' | 'state' | 'error';
  /** Position in ms. */
  t?: number;
  /** Duration in ms. */
  d?: number;
  /** YT.PlayerState for `state`. */
  s?: number;
  playing?: boolean;
  code?: number;
  /** The video the message is about (stale messages from a previous video are dropped). */
  v?: string;
  /** Date.now() in the WebView when the message was made (the same clock as the app's). */
  at?: number;
}

export function playerHtml(videoId: string, startMs: number, autoplay: boolean): string {
  const config = JSON.stringify({ videoId, startMs: Math.max(0, Math.round(startMs)), autoplay, origin: EMBED_ORIGIN });
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#player{position:absolute;inset:0;width:100%;height:100%}</style>
</head><body><div id="player"></div>
<script>
(function () {
  var cfg = ${config};
  var p = null;
  function post(m) { m.v = cfg.videoId; m.at = Date.now(); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  function now() { return p && p.getCurrentTime ? p.getCurrentTime() * 1000 : 0; }
  function playing() { return !!p && p.getPlayerState && p.getPlayerState() === 1; }
  function tick() { if (playing()) post({ type: 'time', t: now(), d: (p.getDuration() || 0) * 1000, playing: true }); }
  window.lyrix = {
    play: function () { if (p) p.playVideo(); },
    pause: function () { if (p) p.pauseVideo(); },
    seek: function (ms) { if (p) { p.seekTo(ms / 1000, true); post({ type: 'time', t: ms, playing: playing() }); } }
  };
  window.onYouTubeIframeAPIReady = function () {
    p = new YT.Player('player', {
      host: 'https://www.youtube-nocookie.com',
      videoId: cfg.videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        playsinline: 1, rel: 0, iv_load_policy: 3, enablejsapi: 1, origin: cfg.origin,
        autoplay: cfg.autoplay ? 1 : 0, start: Math.floor(cfg.startMs / 1000)
      },
      events: {
        onReady: function () {
          if (cfg.startMs > 1000) p.seekTo(cfg.startMs / 1000, true);
          if (cfg.autoplay) p.playVideo();
          post({ type: 'ready', d: (p.getDuration() || 0) * 1000, t: now() });
          setInterval(tick, 250);
        },
        onStateChange: function (e) { post({ type: 'state', s: e.data, t: now(), d: (p.getDuration() || 0) * 1000 }); },
        onError: function (e) { post({ type: 'error', code: e.data }); }
      }
    });
  };
  var s = document.createElement('script');
  s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = function () { console.log('lyrix-player: iframe_api failed to load'); post({ type: 'error', code: -1 }); };
  document.head.appendChild(s);
})();
</script>
</body></html>`;
}

/**
 * The YouTube player for the current full song. Mount it only while it is on
 * screen: unmounting stops the video (the controller keeps the position, and
 * the next mount resumes from there).
 */
export function YouTubePlayer({ videoId, style }: { videoId: string; style?: StyleProp<ViewStyle> }) {
  // `WebView<object>`: the default type argument (undefined) collapses the props to `never`.
  const ref = useRef<WebView<object>>(null);
  // Fixed for the lifetime of this WebView: where to start and whether to autoplay.
  const start = useRef<{ videoId: string; html: string } | null>(null);
  if (!start.current || start.current.videoId !== videoId) {
    const { startMs, autoplay } = player.takeVideoStart();
    start.current = { videoId, html: playerHtml(videoId, startMs, autoplay) };
  }

  useEffect(() => {
    const run = (js: string) => ref.current?.injectJavaScript(`window.lyrix && window.lyrix.${js}; true;`);
    const bridge: VideoBridge = {
      play: () => run('play()'),
      pause: () => run('pause()'),
      seek: (ms) => run(`seek(${Math.max(0, Math.round(ms))})`),
    };
    player.attachVideo(bridge);
    // No background playback: YouTube's player must be visible while it plays.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') bridge.pause();
    });
    return () => {
      sub.remove();
      player.detachVideo(bridge);
    };
  }, [videoId]);

  const onMessage = (event: WebViewMessageEvent) => {
    let m: Message;
    try {
      m = JSON.parse(event.nativeEvent.data) as Message;
    } catch {
      return;
    }
    if (m.v !== videoId) return;
    // One line per player event (not the time ticks): shows up in logcat / Console.app.
    if (m.type !== 'time') console.log(`[youtube] ${videoId} ${m.type}${m.s !== undefined ? ` state=${m.s}` : ''}${m.code !== undefined ? ` code=${m.code}` : ''}`);
    switch (m.type) {
      case 'ready':
        player.onVideoReady(m.d ?? 0);
        break;
      case 'time':
        player.onVideoTime(m.t ?? 0, m.playing ?? false, m.d, m.at);
        break;
      case 'state':
        player.onVideoState(m.s ?? -1, m.t ?? 0, m.d, m.at);
        break;
      case 'error':
        player.onVideoError(m.code ?? 0);
        break;
    }
  };

  return (
    <View style={[styles.frame, style]} testID="youtube-player">
      <WebView<object>
        ref={ref}
        source={{ html: start.current.html, baseUrl: `${EMBED_ORIGIN}/` }}
        originWhitelist={['*']}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsPictureInPictureMediaPlayback={false}
        allowsFullscreenVideo
        allowsAirPlayForMediaPlayback
        setSupportMultipleWindows={false}
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        style={styles.web}
        containerStyle={styles.web}
        // The player page itself (and YouTube's frames) load here; anything the
        // user opens from it (the YouTube logo, the title) goes to the YouTube app or browser.
        onShouldStartLoadWithRequest={(req: ShouldStartLoadRequest) => {
          if (!req.isTopFrame || req.url === 'about:blank' || req.url.startsWith(EMBED_ORIGIN)) return true;
          void Linking.openURL(req.url).catch(() => undefined);
          return false;
        }}
        onError={() => player.onVideoError(-1)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Rounded clipping around a WebView can leave it blank on Android: square corners there.
  frame: {
    minWidth: MIN_PLAYER_SIZE,
    minHeight: MIN_PLAYER_SIZE,
    backgroundColor: '#000',
    ...(Platform.OS === 'ios' ? { borderRadius: 16, overflow: 'hidden' as const } : null),
  },
  web: { flex: 1, backgroundColor: '#000' },
});
