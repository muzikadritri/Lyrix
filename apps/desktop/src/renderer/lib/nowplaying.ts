/**
 * Follows what other apps are playing (Spotify, YouTube Music in a browser,
 * …) through the Windows media controls. Polled while the setting is on and
 * the window is visible. Position is extrapolated between samples with
 * `nowPlayingPosition`, so one poll per second is plenty.
 */
import { createStore, nowPlayingPosition, sameNowPlaying, type NowPlaying } from '@lyrix/shared';
import { bridge } from './bridge';
import { core } from './core';

export const nowPlayingStore = createStore<NowPlaying | null>(null);

const POLL_MS = 1000;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;

/** True when the new sample says something the old one didn't. */
function changed(prev: NowPlaying | null, next: NowPlaying | null): boolean {
  if (!prev || !next) return prev !== next;
  if (!sameNowPlaying(prev, next) || prev.playing !== next.playing || prev.durationMs !== next.durationMs || prev.artworkUrl !== next.artworkUrl) return true;
  const now = Date.now();
  return Math.abs(nowPlayingPosition(prev, now) - nowPlayingPosition(next, now)) > 900;
}

async function poll() {
  timer = null;
  if (!running) return;
  try {
    const np = await bridge.nowPlaying.get();
    if (running && changed(nowPlayingStore.getState(), np)) nowPlayingStore.setState(np);
  } catch {
    // ignore: try again next tick
  }
  if (running) timer = setTimeout(() => void poll(), document.hidden ? POLL_MS * 4 : POLL_MS);
}

function setRunning(on: boolean) {
  if (on === running) return;
  running = on;
  if (on) void poll();
  else {
    if (timer) clearTimeout(timer);
    timer = null;
    nowPlayingStore.setState(null);
  }
}

/** Starts/stops polling with the "Follow other apps" setting. */
export function installNowPlaying() {
  setRunning(core.settings.getState().followNowPlaying);
  core.settings.subscribe((s, prev) => {
    if (s.followNowPlaying !== prev.followNowPlaying) setRunning(s.followNowPlaying);
  });
}

/** Ask the followed app to play/pause/skip. Optimistically updates the sample. */
export async function controlNowPlaying(action: 'play_pause' | 'next' | 'previous') {
  const np = nowPlayingStore.getState();
  if (np && action === 'play_pause') {
    const now = Date.now();
    nowPlayingStore.setState({ ...np, playing: !np.playing, positionMs: nowPlayingPosition(np, now), sampledAt: now });
  }
  await bridge.nowPlaying.control(action).catch(() => false);
  if (running) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void poll(), 250);
  }
}
