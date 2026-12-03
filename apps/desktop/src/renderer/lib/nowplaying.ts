/**
 * Follows what other apps are playing (Spotify, YouTube Music in a browser,
 * …) through the Windows media controls. Polled while the setting is on and
 * the window is visible. Position is extrapolated between samples with
 * `nowPlayingPosition`, so one poll per second is plenty.
 *
 * Only songs are followed: a vlog or a podcast in a browser is ignored (as
 * if nothing played), so Lyrix stays on the last song instead of showing
 * "No lyrics" for a video.
 */
import { createStore, musicHint, nowPlayingKey, nowPlayingPosition, sameNowPlaying, type NowPlaying } from '@lyrix/shared';
import { bridge } from './bridge';
import { core } from './core';

export const nowPlayingStore = createStore<NowPlaying | null>(null);

const POLL_MS = 1000;
let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;
/** A poll is waiting for the app's answer (it schedules the next one itself). */
let polling = false;

/** True when the new sample says something the old one didn't. */
function changed(prev: NowPlaying | null, next: NowPlaying | null): boolean {
  if (!prev || !next) return prev !== next;
  if (!sameNowPlaying(prev, next) || prev.playing !== next.playing || prev.durationMs !== next.durationMs || prev.artworkUrl !== next.artworkUrl) return true;
  const now = Date.now();
  return Math.abs(nowPlayingPosition(prev, now) - nowPlayingPosition(next, now)) > 900;
}

/** Catalog verdicts for browser media: is it a song? (by app + title/artist) */
const verdicts = new Map<string, boolean>();
const checking = new Set<string>();

/** True for a song, false for anything else; undefined while the catalog is being asked. */
function isSong(np: NowPlaying): boolean | undefined {
  const hint = musicHint(np);
  if (hint !== undefined) return hint;
  const key = `${np.appId}|${nowPlayingKey(np)}`;
  if (verdicts.has(key)) return verdicts.get(key);
  if (!checking.has(key)) {
    checking.add(key);
    // A browser tab counts as music when the catalog knows the song (a music video does, a vlog doesn't).
    void core
      .resolveNowPlaying(np)
      .then((track) => verdicts.set(key, track.source !== 'external'))
      .catch(() => verdicts.set(key, false))
      .finally(() => {
        checking.delete(key);
        if (verdicts.size > 300) verdicts.clear();
        if (running && !polling) {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => void poll(), 0);
        }
      });
  }
  return undefined;
}

async function poll() {
  timer = null;
  if (!running) return;
  polling = true;
  try {
    const sample = await bridge.nowPlaying.get();
    const np = sample && isSong(sample) ? sample : null;
    if (running && changed(nowPlayingStore.getState(), np)) nowPlayingStore.setState(np);
  } catch {
    // ignore: try again next tick
  } finally {
    polling = false;
  }
  if (running) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void poll(), document.hidden ? POLL_MS * 4 : POLL_MS);
  }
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
