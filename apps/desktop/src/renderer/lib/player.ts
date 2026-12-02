import {
  createStore,
  parseLrc,
  PlaybackClock,
  plainFromSynced,
  type Lyrics,
  type Track,
} from '@lyrix/shared';
import { bridge, type LocalAudioFile } from './bridge';
import { core, describeError } from './core';

export type PlayMode = 'clock' | 'preview' | 'local';

export interface PlayerState {
  track: Track | null;
  queue: Track[];
  index: number;
  lyrics: Lyrics | null;
  lyricsStatus: 'idle' | 'loading' | 'ready' | 'error';
  lyricsError: string | null;
  mode: PlayMode;
  playing: boolean;
  buffering: boolean;
  durationMs: number;
  lyricsOpen: boolean;
}

const initial: PlayerState = {
  track: null,
  queue: [],
  index: -1,
  lyrics: null,
  lyricsStatus: 'idle',
  lyricsError: null,
  mode: 'clock',
  playing: false,
  buffering: false,
  durationMs: 0,
  lyricsOpen: false,
};

function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** Fallback length when neither the store nor the lyrics know it. */
function estimateDuration(track: Track | null, lyrics: Lyrics | null): number {
  if (track?.durationMs) return track.durationMs;
  if (lyrics?.durationMs) return lyrics.durationMs;
  const last = lyrics?.synced?.[lyrics.synced.length - 1];
  return last ? last.time + 6000 : 0;
}

/**
 * Drives what's "playing":
 *  - clock:   sing-along timer over the full song (music plays elsewhere)
 *  - preview: Apple's 30-second clip through an <audio> element
 *  - local:   a file from disk; the audio element drives lyric sync
 */
export class Player {
  readonly store = createStore<PlayerState>(initial);
  private clock = new PlaybackClock();
  private audio = new Audio();
  private lyricsAbort: AbortController | null = null;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private taskbarTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.audio.preload = 'auto';
    this.audio.addEventListener('play', () => this.patch({ playing: true }));
    this.audio.addEventListener('pause', () => this.patch({ playing: false }));
    this.audio.addEventListener('waiting', () => this.patch({ buffering: true }));
    this.audio.addEventListener('playing', () => this.patch({ buffering: false }));
    this.audio.addEventListener('canplay', () => this.patch({ buffering: false }));
    this.audio.addEventListener('loadedmetadata', () => {
      if (this.state.mode === 'local' && Number.isFinite(this.audio.duration)) {
        this.patch({ durationMs: Math.round(this.audio.duration * 1000) });
      }
    });
    this.audio.addEventListener('ended', () => {
      if (this.state.mode === 'preview') this.stopPreview();
      else if (this.state.mode === 'local') this.patch({ playing: false });
    });
    this.audio.addEventListener('error', () => {
      if (this.state.mode === 'preview') this.stopPreview();
      this.patch({ playing: false, buffering: false });
    });
    this.clock.subscribe((s) => {
      if (this.state.mode === 'clock') this.patch({ playing: s.playing });
      this.scheduleClockEnd();
    });
    this.store.subscribe((s, prev) => {
      if (s.track !== prev.track || s.playing !== prev.playing || s.mode !== prev.mode) this.syncPlatform();
    });
    this.installMediaSession();
  }

  get state(): PlayerState {
    return this.store.getState();
  }

  private patch(p: Partial<PlayerState>) {
    this.store.setState((s) => {
      for (const k of Object.keys(p) as (keyof PlayerState)[]) {
        if (s[k] !== p[k]) return { ...s, ...p };
      }
      return s;
    });
  }

  /** Current position in ms. Cheap — call every animation frame. */
  position(): number {
    return this.state.mode === 'clock' ? this.clock.position() : this.audio.currentTime * 1000;
  }

  duration(): number {
    if (this.state.mode === 'preview') return Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 30_000;
    return this.state.durationMs;
  }

  /** Lyric clock in ms, with the global timing offset applied. */
  lyricTime(): number {
    return this.position() - core.settings.getState().lyricOffsetMs;
  }

  /* --------------------------------- Open -------------------------------- */

  open(track: Track, options: { queue?: Track[]; showLyrics?: boolean; autoplay?: boolean } = {}) {
    const queue = options.queue && options.queue.some((t) => t.id === track.id) ? options.queue : [track];
    const same = this.state.track?.id === track.id;
    if (!same) {
      this.resetAudio();
      this.clock.reset(estimateDuration(track, null));
      this.store.setState({
        ...initial,
        track,
        queue,
        index: queue.findIndex((t) => t.id === track.id),
        durationMs: estimateDuration(track, null),
        lyricsOpen: options.showLyrics ?? this.state.lyricsOpen,
      });
      core.recordView(track);
      void this.loadLyrics(track);
    } else {
      this.patch({ queue, index: queue.findIndex((t) => t.id === track.id), lyricsOpen: options.showLyrics ?? this.state.lyricsOpen });
    }
    if (options.autoplay) this.play();
  }

  async openLocal(file: LocalAudioFile) {
    this.resetAudio();
    const track: Track = {
      id: `local:${hash(file.path.toLowerCase())}`,
      source: 'local',
      title: file.title,
      artist: file.artist,
      album: file.album ?? undefined,
      artworkUrl: file.pictureDataUrl ?? undefined,
      durationMs: file.durationMs ?? undefined,
    };
    let lyrics: Lyrics | null = null;
    if (file.syncedLrc) {
      const lines = parseLrc(file.syncedLrc).lines;
      if (lines.length) {
        lyrics = { trackId: track.id, synced: lines, plain: file.plainLyrics ?? plainFromSynced(lines), instrumental: false, source: 'embedded', fetchedAt: Date.now() };
      }
    } else if (file.plainLyrics) {
      lyrics = { trackId: track.id, synced: null, plain: file.plainLyrics, instrumental: false, source: 'embedded', fetchedAt: Date.now() };
    }
    this.clock.reset(0);
    this.store.setState({
      ...initial,
      track,
      queue: [track],
      index: 0,
      mode: 'local',
      durationMs: file.durationMs ?? 0,
      lyrics,
      lyricsStatus: lyrics ? 'ready' : 'idle',
      lyricsOpen: true,
    });
    this.audio.src = file.src;
    void this.audio.play().catch(() => undefined);
    // Prefer synced lyrics from LRCLIB when the file only has plain text.
    if (!lyrics?.synced) void this.loadLyrics(track, lyrics);
  }

  async loadLyrics(track: Track, fallback: Lyrics | null = null, force = false) {
    this.lyricsAbort?.abort();
    const controller = new AbortController();
    this.lyricsAbort = controller;
    if (!fallback) this.patch({ lyricsStatus: 'loading', lyricsError: null });
    try {
      const lyrics = await core.music.lyrics(track, { signal: controller.signal, force });
      if (controller.signal.aborted || this.state.track?.id !== track.id) return;
      const best = !lyrics.synced && !lyrics.plain && fallback ? fallback : lyrics;
      const durationMs = this.state.mode === 'local' ? this.state.durationMs : estimateDuration(track, best);
      if (this.state.mode === 'clock' && durationMs !== this.clock.durationMs) this.clock.setDuration(durationMs);
      this.patch({ lyrics: best, lyricsStatus: 'ready', lyricsError: null, durationMs });
    } catch (err) {
      if (controller.signal.aborted || this.state.track?.id !== track.id) return;
      if (fallback) this.patch({ lyrics: fallback, lyricsStatus: 'ready' });
      else this.patch({ lyricsStatus: 'error', lyricsError: describeError(err) });
    }
  }

  retryLyrics() {
    const t = this.state.track;
    if (t) void this.loadLyrics(t, null, true);
  }

  /* ------------------------------- Transport ----------------------------- */

  play() {
    if (!this.state.track) return;
    if (this.state.mode === 'clock') this.clock.play();
    else void this.audio.play().catch(() => undefined);
  }

  pause() {
    if (this.state.mode === 'clock') this.clock.pause();
    else this.audio.pause();
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(ms: number) {
    const target = Math.max(0, Math.min(ms, this.duration() || ms));
    if (this.state.mode === 'clock') this.clock.seek(target);
    else this.audio.currentTime = target / 1000;
    this.syncPlatform();
  }

  skip(deltaMs: number) {
    this.seek(this.position() + deltaMs);
  }

  /** Jump to a lyric line (time is lyric time, so add the offset back). */
  seekToLyric(timeMs: number, play = true) {
    this.seek(timeMs + core.settings.getState().lyricOffsetMs);
    if (play) this.play();
  }

  canPrev() {
    return this.state.index > 0 || this.position() > 3000;
  }

  canNext() {
    return this.state.index >= 0 && this.state.index < this.state.queue.length - 1;
  }

  next() {
    const { queue, index, lyricsOpen, playing } = this.state;
    const t = queue[index + 1];
    if (t) this.open(t, { queue, showLyrics: lyricsOpen, autoplay: playing });
  }

  prev() {
    if (this.position() > 3000 || this.state.index <= 0) {
      this.seek(0);
      return;
    }
    const { queue, index, lyricsOpen, playing } = this.state;
    const t = queue[index - 1];
    if (t) this.open(t, { queue, showLyrics: lyricsOpen, autoplay: playing });
  }

  /* -------------------------------- Preview ------------------------------ */

  playPreview() {
    const t = this.state.track;
    if (!t?.previewUrl) return;
    this.clock.pause();
    this.audio.src = t.previewUrl;
    this.patch({ mode: 'preview', buffering: true });
    void this.audio.play().catch(() => this.stopPreview());
  }

  stopPreview() {
    if (this.state.mode !== 'preview') return;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.patch({ mode: 'clock', playing: false, buffering: false });
  }

  /* --------------------------------- View -------------------------------- */

  setLyricsOpen(open: boolean) {
    if (open && !this.state.track) return;
    this.patch({ lyricsOpen: open });
  }

  close() {
    this.resetAudio();
    this.clock.reset(0);
    this.store.setState({ ...initial });
  }

  /* ------------------------------- Internals ----------------------------- */

  private resetAudio() {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
  }

  private scheduleClockEnd() {
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
    if (!this.clock.playing || this.clock.durationMs <= 0) return;
    const remaining = this.clock.durationMs - this.clock.position();
    this.endTimer = setTimeout(() => {
      if (this.state.mode === 'clock' && this.clock.ended()) {
        this.clock.pause();
        if (this.canNext() && this.state.lyricsOpen) this.next();
      }
    }, Math.max(0, remaining) + 50);
  }

  /** Media Session → Windows media flyout / hardware media keys. */
  private installMediaSession() {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // action unsupported
      }
    };
    set('play', () => this.play());
    set('pause', () => this.pause());
    set('previoustrack', () => this.prev());
    set('nexttrack', () => this.next());
    set('seekbackward', () => this.skip(-10_000));
    set('seekforward', () => this.skip(10_000));
    set('seekto', (d) => d.seekTime !== undefined && this.seek(d.seekTime * 1000));
  }

  private syncPlatform() {
    const { track, playing } = this.state;
    const ms = navigator.mediaSession;
    if (ms) {
      if (track) {
        try {
          ms.metadata = new MediaMetadata({
            title: track.title,
            artist: track.artist,
            album: track.album ?? '',
            artwork: track.artworkUrl && !track.artworkUrl.startsWith('data:image/svg')
              ? [{ src: track.artworkUrl, sizes: '600x600', type: 'image/jpeg' }]
              : [],
          });
        } catch {
          // invalid artwork URL
        }
        ms.playbackState = playing ? 'playing' : 'paused';
        const dur = this.duration();
        if (dur > 0 && this.state.mode !== 'clock') {
          try {
            ms.setPositionState({ duration: dur / 1000, position: Math.min(this.position(), dur) / 1000, playbackRate: 1 });
          } catch {
            // ignore
          }
        }
      } else {
        ms.metadata = null;
        ms.playbackState = 'none';
      }
    }
    this.pushTaskbar();
    if (playing && !this.taskbarTimer) this.taskbarTimer = setInterval(() => this.pushTaskbar(), 1000);
    if (!playing && this.taskbarTimer) {
      clearInterval(this.taskbarTimer);
      this.taskbarTimer = null;
    }
  }

  /** Progress on the Windows taskbar button while a song is running. */
  private pushTaskbar() {
    const { track, playing } = this.state;
    const dur = this.duration();
    bridge.taskbar.setProgress(track && dur > 0 && (playing || this.position() > 0) ? this.position() / dur : null, !playing);
  }
}

export const player = new Player();
