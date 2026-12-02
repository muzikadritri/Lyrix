import {
  createStore,
  nowPlayingKey,
  nowPlayingPosition,
  parseLrc,
  pickBestVideo,
  PlaybackClock,
  plainFromSynced,
  rememberMatch,
  sameNowPlaying,
  scoreVideoMatch,
  trackFromNowPlaying,
  YouTubeError,
  youTubeErrorMessage,
  youtubeQuery,
  type Lyrics,
  type NowPlaying,
  type Track,
  type YouTubeMatch,
} from '@lyrix/shared';
import { bridge, type LocalAudioFile } from './bridge';
import { core, describeError } from './core';
import { nav } from './nav';
import { controlNowPlaying, nowPlayingStore } from './nowplaying';
import { toast } from './toast';
import { createVideoPlayer, videoErrorMessage, type VideoPlayer, type VideoState } from './youtube';

/**
 * - clock:   sing-along timer over the full song (music plays elsewhere)
 * - preview: Apple's 30-second clip through an <audio> element
 * - local:   a file from disk; the audio element drives lyric sync
 * - youtube: the full song in YouTube's official embedded player
 * - follow:  another app (Spotify, a browser, …) plays; we follow its clock
 */
export type PlayMode = 'clock' | 'preview' | 'local' | 'youtube' | 'follow';

/** Value of `data-source` on the lyrics view and player bar (for tests). */
export function sourceAttr(mode: PlayMode): string {
  return mode === 'follow' ? 'external' : mode;
}

export interface VideoInfo {
  id: string;
  manual: boolean;
  title?: string;
  channel?: string;
  durationMs?: number;
}

/**
 * off: full songs not tried for this track · searching · ready: a video is
 * loaded · none: no video (no key, nothing found, error) · stopped: the user
 * closed the video player.
 */
export type VideoStatus = 'off' | 'searching' | 'ready' | 'none' | 'stopped';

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
  /** The YouTube video for this track (mode 'youtube', or 'stopped'). */
  video: VideoInfo | null;
  videoStatus: VideoStatus;
  /** Latest sample from the followed app (mode 'follow'). */
  external: NowPlaying | null;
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
  video: null,
  videoStatus: 'off',
  external: null,
};

const infoFrom = (m: YouTubeMatch): VideoInfo => ({ id: m.videoId!, manual: Boolean(m.manual), title: m.title, channel: m.channel, durationMs: m.durationMs });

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

/** Drives what's "playing" (see PlayMode). */
export class Player {
  readonly store = createStore<PlayerState>(initial);
  private clock = new PlaybackClock();
  private audio = new Audio();
  private lyricsAbort: AbortController | null = null;
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  private taskbarTimer: ReturnType<typeof setInterval> | null = null;

  private video: VideoPlayer | null = null;
  private videoHost: HTMLElement | null = null;
  private videoAbort: AbortController | null = null;
  private pendingVideo: { startMs: number; autoplay: boolean } | null = null;
  /** Videos that failed in this session (never retried automatically). */
  private failedVideos = new Set<string>();
  /** YouTube key problems are announced once per session. */
  private announced = new Set<string>();
  private fakeVideo = false;
  private pausedWhileHidden = false;
  private followKey: string | null = null;
  /** Opens the "Use a YouTube link" dialog (set by the UI). */
  onAskLink: ((track: Track) => void) | null = null;

  constructor() {
    this.audio.preload = 'auto';
    // The <audio> element only speaks for preview and local playback (its
    // events can arrive late, after switching to YouTube or another app).
    const audioMode = () => this.state.mode === 'preview' || this.state.mode === 'local';
    const fromAudio = (p: Partial<PlayerState>) => audioMode() && this.patch(p);
    this.audio.addEventListener('play', () => fromAudio({ playing: true }));
    this.audio.addEventListener('pause', () => fromAudio({ playing: false }));
    this.audio.addEventListener('waiting', () => fromAudio({ buffering: true }));
    this.audio.addEventListener('playing', () => fromAudio({ buffering: false }));
    this.audio.addEventListener('canplay', () => fromAudio({ buffering: false }));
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
      fromAudio({ playing: false, buffering: false });
    });
    this.clock.subscribe((s) => {
      if (this.state.mode === 'clock') this.patch({ playing: s.playing });
      this.scheduleClockEnd();
    });
    this.store.subscribe((s, prev) => {
      if (s.track !== prev.track || s.playing !== prev.playing || s.mode !== prev.mode) this.syncPlatform();
    });
    this.installMediaSession();
    nowPlayingStore.subscribe((np) => this.onNowPlaying(np));
    // YouTube's player must be visible while it plays: no background audio.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state.mode === 'youtube' && this.state.playing) {
        this.pause();
        this.pausedWhileHidden = true;
      } else if (!document.hidden && this.pausedWhileHidden) {
        this.pausedWhileHidden = false;
        toast('Paused while Lyrix was hidden', { action: { label: 'Resume', run: () => this.play() } });
      }
    });
  }

  /** Fixtures mode: a stand-in for the YouTube player (no network). */
  setFakeVideo(on: boolean) {
    this.fakeVideo = on;
  }

  /** The element the video player lives in (see VideoHost). */
  attachVideoHost(el: HTMLElement | null) {
    this.videoHost = el;
    if (el) this.mountVideo();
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
    switch (this.state.mode) {
      case 'clock':
        return this.clock.position();
      case 'youtube':
        return this.video ? this.video.currentTime() : (this.pendingVideo?.startMs ?? 0);
      case 'follow':
        return this.state.external ? nowPlayingPosition(this.state.external) : 0;
      default:
        return this.audio.currentTime * 1000;
    }
  }

  duration(): number {
    switch (this.state.mode) {
      case 'preview':
        return Number.isFinite(this.audio.duration) ? this.audio.duration * 1000 : 30_000;
      case 'youtube':
        return this.video?.duration() || this.state.durationMs;
      case 'follow':
        return this.state.external?.durationMs ?? this.state.durationMs;
      default:
        return this.state.durationMs;
    }
  }

  /** Lyric clock in ms, with the global timing offset applied. */
  lyricTime(): number {
    return this.position() - core.settings.getState().lyricOffsetMs;
  }

  /* --------------------------------- Open -------------------------------- */

  open(track: Track, options: { queue?: Track[]; showLyrics?: boolean; autoplay?: boolean } = {}) {
    const queue = options.queue && options.queue.some((t) => t.id === track.id) ? options.queue : [track];
    const same = this.state.track?.id === track.id && this.state.mode !== 'follow';
    if (!same) {
      this.videoAbort?.abort();
      this.destroyVideo();
      this.followKey = null;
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
      void this.findFullSong(track);
    } else {
      this.patch({ queue, index: queue.findIndex((t) => t.id === track.id), lyricsOpen: options.showLyrics ?? this.state.lyricsOpen });
    }
    if (options.autoplay) this.play();
  }

  async openLocal(file: LocalAudioFile) {
    this.videoAbort?.abort();
    this.destroyVideo();
    this.followKey = null;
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
      const { mode, external } = this.state;
      // The real player knows the length; otherwise estimate from the lyrics.
      const durationMs =
        mode === 'local' || mode === 'youtube' ? this.state.durationMs : mode === 'follow' && external?.durationMs ? external.durationMs : estimateDuration(track, best);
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
    switch (this.state.mode) {
      case 'clock':
        this.clock.play();
        break;
      case 'youtube':
        if (this.video) this.video.play();
        else if (this.pendingVideo) this.pendingVideo.autoplay = true;
        break;
      case 'follow':
        if (!this.state.playing) void controlNowPlaying('play_pause');
        break;
      default:
        void this.audio.play().catch(() => undefined);
    }
  }

  pause() {
    switch (this.state.mode) {
      case 'clock':
        this.clock.pause();
        break;
      case 'youtube':
        if (this.video) this.video.pause();
        else if (this.pendingVideo) this.pendingVideo.autoplay = false;
        break;
      case 'follow':
        if (this.state.playing) void controlNowPlaying('play_pause');
        break;
      default:
        this.audio.pause();
    }
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  /** True when the position can be changed from Lyrix. */
  canSeek(): boolean {
    return this.state.mode !== 'follow';
  }

  seek(ms: number) {
    const target = Math.max(0, Math.min(ms, this.duration() || ms));
    switch (this.state.mode) {
      case 'clock':
        this.clock.seek(target);
        break;
      case 'youtube':
        if (this.video) this.video.seek(target);
        else if (this.pendingVideo) this.pendingVideo.startMs = target;
        break;
      case 'follow':
        return; // the other app owns the position
      default:
        this.audio.currentTime = target / 1000;
    }
    this.syncPlatform();
  }

  skip(deltaMs: number) {
    this.seek(this.position() + deltaMs);
  }

  /** Jump to a lyric line (time is lyric time, so add the offset back). */
  seekToLyric(timeMs: number, play = true) {
    if (!this.canSeek()) return;
    this.seek(timeMs + core.settings.getState().lyricOffsetMs);
    if (play) this.play();
  }

  canPrev() {
    return this.state.mode === 'follow' || this.state.index > 0 || this.position() > 3000;
  }

  canNext() {
    if (this.state.mode === 'follow') return true;
    return this.state.index >= 0 && this.state.index < this.state.queue.length - 1;
  }

  next() {
    if (this.state.mode === 'follow') {
      void controlNowPlaying('next');
      return;
    }
    const { queue, index, lyricsOpen, playing } = this.state;
    const t = queue[index + 1];
    if (t) this.open(t, { queue, showLyrics: lyricsOpen, autoplay: playing });
  }

  prev() {
    if (this.state.mode === 'follow') {
      void controlNowPlaying('previous');
      return;
    }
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
    if (this.state.mode === 'youtube') this.fallbackToClock(this.position(), 'stopped');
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
    this.videoAbort?.abort();
    this.destroyVideo();
    this.followKey = null;
    this.resetAudio();
    this.clock.reset(0);
    this.store.setState({ ...initial });
  }

  /* ------------------------------ Full songs ----------------------------- */

  /** Looks for the full song on YouTube and plays it when found. */
  private async findFullSong(track: Track, explicit = false) {
    const settings = core.settings.getState();
    if ((!settings.fullSongs && !explicit) || track.source === 'local' || track.source === 'external') return;
    this.videoAbort?.abort();
    const controller = new AbortController();
    this.videoAbort = controller;
    this.patch({ videoStatus: 'searching' });
    const stale = () => controller.signal.aborted || this.state.track?.id !== track.id;
    try {
      const match = await core.findYouTubeVideo(track, { signal: controller.signal });
      if (stale()) return;
      if (!match?.videoId || this.failedVideos.has(match.videoId)) {
        this.patch({ videoStatus: 'none' });
        if (explicit) {
          toast('No full song found on YouTube.', { action: { label: 'Paste a link', run: () => this.onAskLink?.(track) } });
        }
        return;
      }
      this.startVideo(infoFrom(match), { startMs: this.state.mode === 'clock' ? this.clock.position() : 0, autoplay: true });
    } catch (err) {
      if (stale()) return;
      this.patch({ videoStatus: 'none' });
      this.reportYouTubeError(err, explicit);
    }
  }

  /** Key / quota problems: one toast each per session; no key stays silent. */
  private reportYouTubeError(err: unknown, explicit: boolean) {
    if (!(err instanceof YouTubeError)) {
      if (explicit) toast(describeError(err), { tone: 'error' });
      return;
    }
    const loud = ['quota', 'invalid_key', 'api_disabled'].includes(err.code);
    if (!explicit && (!loud || this.announced.has(err.code))) return;
    this.announced.add(err.code);
    toast(youTubeErrorMessage(err.code), {
      tone: 'error',
      durationMs: 6000,
      action: err.code === 'network' || err.code === 'invalid_link' ? undefined : { label: 'Settings', run: () => nav.push({ name: 'settings' }) },
    });
  }

  private startVideo(info: VideoInfo, options: { startMs: number; autoplay: boolean }) {
    this.destroyVideo();
    this.clock.pause();
    if (this.state.mode === 'preview') this.resetAudio();
    this.pendingVideo = { ...options };
    const durationMs = info.durationMs ?? this.state.durationMs;
    this.patch({ mode: 'youtube', video: info, videoStatus: 'ready', playing: false, buffering: options.autoplay, durationMs });
    this.mountVideo();
  }

  /** Creates the video player once both a video and the host element exist. */
  private mountVideo() {
    const { video: info, track, mode } = this.state;
    if (!this.videoHost || !info || !track || mode !== 'youtube' || this.video) return;
    const start = this.pendingVideo ?? { startMs: 0, autoplay: false };
    const trackId = track.id;
    let vp: VideoPlayer | null = null;
    const live = () => vp !== null && this.video === vp && this.state.track?.id === trackId;
    vp = createVideoPlayer(
      this.videoHost,
      {
        videoId: info.id,
        startMs: start.startMs,
        autoplay: start.autoplay,
        track,
        title: info.title,
        channel: info.channel,
        durationHintMs: info.durationMs ?? track.durationMs,
        events: {
          onReady: (d) => {
            if (!live()) return;
            this.pendingVideo = null;
            if (d > 0) this.patch({ durationMs: Math.round(d) });
          },
          onState: (st) => live() && this.onVideoState(st),
          onError: (code) => live() && this.onVideoError(code),
        },
      },
      this.fakeVideo,
    );
    this.video = vp;
  }

  private onVideoState(st: VideoState) {
    switch (st) {
      case 'playing':
        this.pausedWhileHidden = false;
        this.patch({ playing: true, buffering: false, durationMs: Math.round(this.video?.duration() || this.state.durationMs) });
        break;
      case 'paused':
        this.patch({ playing: false, buffering: false });
        break;
      case 'buffering':
        this.patch({ buffering: true });
        break;
      case 'ended': {
        this.patch({ playing: false, buffering: false });
        const { queue, index, lyricsOpen } = this.state;
        const t = queue[index + 1];
        if (t) this.open(t, { queue, showLyrics: lyricsOpen });
        break;
      }
      default:
        break;
    }
  }

  private onVideoError(code: number) {
    const { video: info, track } = this.state;
    if (!info || !track) return;
    if (code === -1) {
      toast("Couldn't load the YouTube player. Check your connection.", { tone: 'error' });
    } else {
      toast(videoErrorMessage(code), { tone: 'error', durationMs: 5000 });
      this.failedVideos.add(info.id);
      if (!info.manual) core.clearYouTubeMatch(track.id);
    }
    this.fallbackToClock(this.position(), 'none');
  }

  /** Back to the sing-along timer at `positionMs` (paused). */
  private fallbackToClock(positionMs: number, status: VideoStatus) {
    this.destroyVideo();
    const { track, lyrics, video } = this.state;
    const durationMs = estimateDuration(track, lyrics);
    this.clock.reset(durationMs);
    if (positionMs > 0) this.clock.seek(Math.min(positionMs, durationMs || positionMs));
    this.patch({ mode: 'clock', playing: false, buffering: false, durationMs, videoStatus: status, video: status === 'stopped' ? video : null });
  }

  private destroyVideo() {
    this.pendingVideo = null;
    if (this.video) {
      const v = this.video;
      this.video = null;
      v.destroy();
    }
  }

  /** Stops the YouTube player (closing the mini player). The lyrics stay. */
  stopVideo() {
    if (this.state.mode === 'youtube') this.fallbackToClock(this.position(), 'stopped');
  }

  /** Plays the full song again after it was stopped, or searches for it. */
  playFullSong() {
    const { track, video, mode } = this.state;
    if (!track || mode === 'youtube') return;
    if (video) this.startVideo(video, { startMs: mode === 'clock' ? this.clock.position() : 0, autoplay: true });
    else void this.findFullSong(track, true);
  }

  /** Searches again and plays a different video than the current one. */
  async findAnotherVideo() {
    const track = this.state.track;
    if (!track || track.source === 'local' || track.source === 'external') return;
    const current = this.state.video?.id;
    this.videoAbort?.abort();
    const controller = new AbortController();
    this.videoAbort = controller;
    const before = this.state.videoStatus;
    this.patch({ videoStatus: 'searching' });
    try {
      const country = core.settings.getState().country;
      const videos = await core.youtube.search(youtubeQuery(track), { signal: controller.signal, maxResults: 10 });
      if (controller.signal.aborted || this.state.track?.id !== track.id) return;
      const candidates = videos.filter((v) => v.id !== current && !this.failedVideos.has(v.id));
      const best =
        pickBestVideo(track, candidates, country) ??
        candidates
          .map((v) => ({ v, score: scoreVideoMatch(track, v, country) }))
          .filter((c) => c.score >= 0)
          .sort((a, b) => b.score - a.score)[0]?.v ??
        null;
      if (!best) {
        this.patch({ videoStatus: before === 'searching' ? 'none' : before });
        toast('No other video found for this song.');
        return;
      }
      const match: YouTubeMatch = { videoId: best.id, title: best.title, channel: best.channel, durationMs: best.durationMs, matchedAt: Date.now() };
      core.youtubeMatches.setState((m) => rememberMatch(m, track.id, match));
      this.startVideo(infoFrom(match), { startMs: 0, autoplay: true });
      toast(`Now playing “${best.title}”`);
    } catch (err) {
      if (controller.signal.aborted) return;
      this.patch({ videoStatus: before === 'searching' ? 'none' : before });
      this.reportYouTubeError(err, true);
    }
  }

  /** Plays a pasted YouTube link for `track` (remembered for next time). Throws on a bad link. */
  useYouTubeLink(track: Track, input: string) {
    const match = core.setYouTubeLink(track, input);
    this.failedVideos.delete(match.videoId!);
    if (this.state.track?.id === track.id && this.state.mode !== 'follow') {
      this.videoAbort?.abort();
      this.startVideo(infoFrom(match), { startMs: 0, autoplay: true });
    } else {
      this.open(track, { showLyrics: true });
    }
  }

  /* --------------------------- Follow other apps -------------------------- */

  /** Shows lyrics for what another app is playing, following its clock. */
  follow(np: NowPlaying, options: { showLyrics?: boolean } = {}) {
    this.videoAbort?.abort();
    this.destroyVideo();
    this.resetAudio();
    this.clock.pause();
    const key = nowPlayingKey(np);
    this.followKey = key;
    const fallback = trackFromNowPlaying(np);
    this.store.setState({
      ...initial,
      track: fallback,
      queue: [fallback],
      index: 0,
      mode: 'follow',
      external: np,
      playing: np.playing,
      durationMs: np.durationMs ?? 0,
      lyricsStatus: 'loading',
      lyricsOpen: options.showLyrics ?? true,
    });
    void core
      .resolveNowPlaying(np)
      .catch(() => fallback)
      .then((resolved) => {
        if (this.state.mode !== 'follow' || this.followKey !== key) return;
        const track: Track = {
          ...resolved,
          durationMs: resolved.durationMs ?? np.durationMs,
          artworkUrl: resolved.artworkUrl ?? np.artworkUrl,
        };
        this.patch({ track, queue: [track] });
        void this.loadLyrics(track);
      });
  }

  private onNowPlaying(np: NowPlaying | null) {
    if (this.state.mode !== 'follow') return;
    if (!np) {
      // The app stopped reporting (closed, or following was turned off): freeze the clock.
      const ext = this.state.external;
      const now = Date.now();
      this.patch({ playing: false, external: ext ? { ...ext, playing: false, positionMs: nowPlayingPosition(ext, now), sampledAt: now } : null });
      return;
    }
    if (!sameNowPlaying(this.state.external, np)) {
      this.follow(np, { showLyrics: this.state.lyricsOpen });
      return;
    }
    this.patch({ external: np, playing: np.playing, durationMs: np.durationMs ?? this.state.durationMs });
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
    const { track: current, playing, mode } = this.state;
    // When following another app, that app owns the media controls.
    const track = mode === 'follow' ? null : current;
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
    const { playing, mode } = this.state;
    const track = mode === 'follow' ? null : this.state.track;
    const dur = this.duration();
    bridge.taskbar.setProgress(track && dur > 0 && (playing || this.position() > 0) ? this.position() / dur : null, !playing);
  }
}

export const player = new Player();
