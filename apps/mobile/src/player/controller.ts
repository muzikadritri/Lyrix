import {
  createStore,
  guessFromFilename,
  isAbortError,
  PlaybackClock,
  type Lyrics,
  type Store,
  type Track,
} from '@lyrix/shared';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { Platform } from 'react-native';
import { core } from '../core';

export type LyricsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; lyrics: Lyrics }
  | { status: 'error'; message: string };

/**
 * - `singalong`: a virtual clock runs over the full song length while the
 *   music plays somewhere else (another app, a speaker, the radio).
 * - `local`: an imported audio file plays and drives the lyrics directly.
 */
export type PlayerMode = 'singalong' | 'local';

export interface PlayerSnapshot {
  track: Track | null;
  mode: PlayerMode;
  lyrics: LyricsState;
  playing: boolean;
  durationMs: number;
  /** Per-session sync nudge in ms (positive = lyrics later). */
  sessionOffsetMs: number;
  preview: { trackId: string | null; playing: boolean; loading: boolean };
}

const INITIAL: PlayerSnapshot = {
  track: null,
  mode: 'singalong',
  lyrics: { status: 'idle' },
  playing: false,
  durationMs: 0,
  sessionOffsetMs: 0,
  preview: { trackId: null, playing: false, loading: false },
};

/** Fallback length when neither the track nor the lyrics say how long it is. */
function inferDuration(track: Track | null, lyrics: Lyrics | null): number {
  if (track?.durationMs) return track.durationMs;
  if (lyrics?.durationMs) return lyrics.durationMs;
  const last = lyrics?.synced?.[lyrics.synced.length - 1];
  return last ? last.time + 8000 : 0;
}

/**
 * Owns everything about "what is playing": the current track, its lyrics,
 * the sing-along clock, imported-file playback and 30-second previews.
 * UI reads snapshots from `store` and polls `position()` once per frame.
 */
export class PlayerController {
  readonly store: Store<PlayerSnapshot> = createStore(INITIAL);
  private clock = new PlaybackClock();
  private localPlayer: AudioPlayer | null = null;
  private previewPlayer: AudioPlayer | null = null;
  private lyricsAbort: AbortController | null = null;
  private audioConfigured = false;

  constructor() {
    this.clock.subscribe((s) => this.patch({ playing: s.playing }));
  }

  private patch(p: Partial<PlayerSnapshot>) {
    this.store.setState((s) => ({ ...s, ...p }));
  }

  get snapshot(): PlayerSnapshot {
    return this.store.getState();
  }

  private async configureAudio() {
    if (this.audioConfigured) return;
    this.audioConfigured = true;
    try {
      await setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: true,
        interruptionMode: 'doNotMix',
      });
    } catch {
      // Not fatal: playback still works with the default session.
    }
  }

  /* ------------------------------ Position ------------------------------ */

  /** Raw playback position in ms. */
  position(): number {
    if (this.snapshot.mode === 'local' && this.localPlayer) return (this.localPlayer.currentTime || 0) * 1000;
    return this.clock.position();
  }

  /** Position on the lyrics timeline (raw position minus offsets). */
  lyricTime(globalOffsetMs: number): number {
    return this.position() - globalOffsetMs - this.snapshot.sessionOffsetMs;
  }

  /* ------------------------------- Loading ------------------------------ */

  /** Make `track` the current track and fetch its lyrics. Paused at 0:00. */
  open(track: Track): void {
    if (this.snapshot.track?.id === track.id) return;
    this.stopLocal();
    this.clock.reset(track.durationMs ?? 0);
    this.patch({
      track,
      mode: 'singalong',
      lyrics: { status: 'loading' },
      playing: false,
      durationMs: track.durationMs ?? 0,
      sessionOffsetMs: 0,
    });
    core.recordView(track);
    void this.loadLyrics(track);
  }

  async retryLyrics(): Promise<void> {
    const track = this.snapshot.track;
    if (!track) return;
    this.patch({ lyrics: { status: 'loading' } });
    await this.loadLyrics(track, true);
  }

  private async loadLyrics(track: Track, force = false) {
    this.lyricsAbort?.abort();
    const controller = new AbortController();
    this.lyricsAbort = controller;
    try {
      const lyrics = await core.music.lyrics(track, { signal: controller.signal, force });
      if (this.snapshot.track?.id !== track.id) return;
      const durationMs = this.snapshot.mode === 'local' ? this.snapshot.durationMs : inferDuration(track, lyrics);
      if (this.snapshot.mode !== 'local') this.clock.setDuration(durationMs);
      this.patch({ lyrics: { status: 'ready', lyrics }, durationMs });
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) return;
      if (this.snapshot.track?.id !== track.id) return;
      this.patch({
        lyrics: {
          status: 'error',
          message: err instanceof Error && /network|fetch|timeout/i.test(err.message)
            ? 'You appear to be offline.'
            : 'Lyrics are unavailable right now.',
        },
      });
    }
  }

  /** Play an audio file picked from Files — the audio itself drives the lyrics. */
  async openLocalFile(file: { uri: string; name: string; size?: number }): Promise<void> {
    await this.configureAudio();
    this.stopPreview();
    this.stopLocal();
    const guess = guessFromFilename(file.name);
    const track: Track = {
      id: `local:${file.name}:${file.size ?? 0}`,
      source: 'local',
      title: guess.title,
      artist: guess.artist ?? 'Unknown artist',
    };
    const player = createAudioPlayer({ uri: file.uri, name: file.name }, { updateInterval: 250 });
    this.localPlayer = player;
    player.addListener('playbackStatusUpdate', (status: AudioStatus) => this.onLocalStatus(status));
    this.clock.reset(0);
    this.patch({
      track,
      mode: 'local',
      lyrics: { status: 'loading' },
      playing: false,
      durationMs: 0,
      sessionOffsetMs: 0,
    });
    void this.loadLyrics(track);
    player.play();
    this.setLockScreen(player, track);
  }

  private onLocalStatus(status: AudioStatus) {
    const durationMs = status.duration ? Math.round(status.duration * 1000) : this.snapshot.durationMs;
    const next: Partial<PlayerSnapshot> = {};
    if (status.playing !== this.snapshot.playing) next.playing = status.playing;
    if (durationMs !== this.snapshot.durationMs) next.durationMs = durationMs;
    if (status.didJustFinish) next.playing = false;
    if (Object.keys(next).length) this.patch(next);
  }

  private stopLocal() {
    if (!this.localPlayer) return;
    try {
      this.localPlayer.pause();
      this.localPlayer.remove();
    } catch {
      // already released
    }
    this.localPlayer = null;
  }

  /* ------------------------------ Transport ----------------------------- */

  play(): void {
    if (!this.snapshot.track) return;
    if (this.snapshot.mode === 'local' && this.localPlayer) {
      if (this.snapshot.durationMs && this.position() >= this.snapshot.durationMs - 250) void this.localPlayer.seekTo(0);
      this.localPlayer.play();
      return;
    }
    if (this.snapshot.preview.playing) this.stopPreview();
    this.clock.play();
  }

  pause(): void {
    if (this.snapshot.mode === 'local' && this.localPlayer) {
      this.localPlayer.pause();
      return;
    }
    this.clock.pause();
  }

  toggle(): void {
    if (this.snapshot.playing) this.pause();
    else this.play();
  }

  seek(ms: number): void {
    const clamped = Math.max(0, this.snapshot.durationMs ? Math.min(ms, this.snapshot.durationMs) : ms);
    if (this.snapshot.mode === 'local' && this.localPlayer) {
      void this.localPlayer.seekTo(clamped / 1000);
      return;
    }
    this.clock.seek(clamped);
  }

  /** Jump so that a lyric line starting at `lyricMs` is "now". */
  seekToLyric(lyricMs: number, globalOffsetMs: number): void {
    this.seek(lyricMs + globalOffsetMs + this.snapshot.sessionOffsetMs + 30);
  }

  skip(deltaMs: number): void {
    this.seek(this.position() + deltaMs);
  }

  nudgeOffset(deltaMs: number): void {
    const next = Math.max(-10_000, Math.min(10_000, this.snapshot.sessionOffsetMs + deltaMs));
    this.patch({ sessionOffsetMs: Math.round(next / 50) * 50 });
  }

  resetOffset(): void {
    this.patch({ sessionOffsetMs: 0 });
  }

  /** Stop everything and clear the now-playing track. */
  close(): void {
    this.lyricsAbort?.abort();
    this.stopPreview();
    this.stopLocal();
    this.clock.reset(0);
    this.store.setState(INITIAL);
  }

  /* ------------------------------- Preview ------------------------------ */

  async togglePreview(track: Track): Promise<void> {
    const { preview } = this.snapshot;
    if (preview.trackId === track.id && (preview.playing || preview.loading)) {
      this.stopPreview();
      return;
    }
    if (!track.previewUrl) return;
    await this.configureAudio();
    // The preview is real audio: pause anything else that is "playing".
    this.clock.pause();
    this.localPlayer?.pause();
    this.stopPreview();
    const player = createAudioPlayer({ uri: track.previewUrl }, { updateInterval: 500 });
    this.previewPlayer = player;
    this.patch({ preview: { trackId: track.id, playing: false, loading: true } });
    player.addListener('playbackStatusUpdate', (status: AudioStatus) => {
      if (this.previewPlayer !== player) return;
      if (status.didJustFinish) {
        this.stopPreview();
        return;
      }
      const loading = !status.isLoaded || (status.isBuffering && !status.playing);
      const cur = this.snapshot.preview;
      if (cur.playing !== status.playing || cur.loading !== loading) {
        this.patch({ preview: { trackId: track.id, playing: status.playing, loading } });
      }
    });
    player.play();
    this.setLockScreen(player, track);
  }

  previewProgress(): number {
    const p = this.previewPlayer;
    if (!p || !p.duration) return 0;
    return Math.min(1, (p.currentTime || 0) / p.duration);
  }

  stopPreview(): void {
    const p = this.previewPlayer;
    this.previewPlayer = null;
    if (p) {
      try {
        p.pause();
        p.remove();
      } catch {
        // already released
      }
    }
    if (this.snapshot.preview.trackId) this.patch({ preview: { trackId: null, playing: false, loading: false } });
  }

  /**
   * Lock-screen / notification media controls. On Android this also runs
   * playback in a media foreground service, which is what keeps audio going
   * once the app is in the background.
   */
  private setLockScreen(player: AudioPlayer, track: Track) {
    if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
    try {
      player.setActiveForLockScreen(true, {
        title: track.title,
        artist: track.artist,
        albumTitle: track.album,
        artworkUrl: track.artworkUrl?.startsWith('http') ? track.artworkUrl : undefined,
      });
    } catch {
      // Lock screen controls are best-effort.
    }
  }
}

export const player = new PlayerController();
