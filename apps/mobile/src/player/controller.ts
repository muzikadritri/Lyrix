import {
  createStore,
  guessFromFilename,
  isAbortError,
  pickBestVideo,
  PlaybackClock,
  rememberMatch,
  scoreVideoMatch,
  YouTubeError,
  youTubeErrorMessage,
  youtubePlayerErrorMessage,
  youtubeQuery,
  type Lyrics,
  type Store,
  type Track,
  type YouTubeMatch,
} from '@lyrix/shared';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { Platform } from 'react-native';
import { showToast } from '../components/Toast';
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
 * - `youtube`: the full song plays in YouTube's official player on the
 *   lyrics screen, and the player's clock drives the lyrics.
 */
export type PlayerMode = 'singalong' | 'local' | 'youtube';

/** The full-song (YouTube) side of the current track. */
export type FullSongState =
  /** Full songs are off, there is no API key, the track can't have one, or (`declined`) the user chose sing-along. */
  | { status: 'off'; declined?: boolean }
  | { status: 'searching' }
  | { status: 'ready'; videoId: string; title?: string; channel?: string; manual?: boolean }
  /** Searched: nothing on YouTube fits. */
  | { status: 'none' }
  | { status: 'error'; message: string };

/** Commands the on-screen YouTube player accepts (see YouTubePlayer). */
export interface VideoBridge {
  play(): void;
  pause(): void;
  seek(ms: number): void;
}

export interface PlayerSnapshot {
  track: Track | null;
  mode: PlayerMode;
  lyrics: LyricsState;
  playing: boolean;
  durationMs: number;
  /** Per-session sync nudge in ms (positive = lyrics later). */
  sessionOffsetMs: number;
  preview: { trackId: string | null; playing: boolean; loading: boolean };
  fullSong: FullSongState;
}

const INITIAL: PlayerSnapshot = {
  track: null,
  mode: 'singalong',
  lyrics: { status: 'idle' },
  playing: false,
  durationMs: 0,
  sessionOffsetMs: 0,
  preview: { trackId: null, playing: false, loading: false },
  fullSong: { status: 'off' },
};

/** Fallback length when neither the track nor the lyrics say how long it is. */
function inferDuration(track: Track | null, lyrics: Lyrics | null): number {
  if (track?.durationMs) return track.durationMs;
  if (lyrics?.durationMs) return lyrics.durationMs;
  const last = lyrics?.synced?.[lyrics.synced.length - 1];
  return last ? last.time + 8000 : 0;
}

/** When a YouTube report was taken: its own timestamp if plausible (within the last second), else now. */
function sampledAt(at: number | undefined): number {
  const now = Date.now();
  return at !== undefined && Number.isFinite(at) && at <= now && now - at < 1000 ? at : now;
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
  private videoAbort: AbortController | null = null;
  private audioConfigured = false;
  /** The YouTube player on screen, if any. */
  private video: VideoBridge | null = null;
  /** Last position the YouTube player reported (interpolated while playing). */
  private videoClock = { timeMs: 0, sampledAt: 0, playing: false };
  /** Last position handed out in YouTube mode (small steps back are held, see `position`). */
  private lastVideoMs = 0;
  private videoDurationMs = 0;
  /** Whether the next YouTube player that mounts should start playing. */
  private videoAutoplay = false;
  /** Videos that failed to play in this session (not offered again). */
  private failedVideos = new Set<string>();
  /** YouTube key/quota problems already announced this session. */
  private announced = new Set<string>();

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
    const { mode, durationMs } = this.snapshot;
    if (mode === 'local' && this.localPlayer) return (this.localPlayer.currentTime || 0) * 1000;
    if (mode === 'youtube') {
      const c = this.videoClock;
      let t = c.playing ? c.timeMs + Math.min(1500, Date.now() - c.sampledAt) : c.timeMs;
      // Between the player's reports the clock runs on its own; when a report
      // lands slightly behind, hold instead of stepping back (no jitter). Seeks pass.
      if (c.playing && t < this.lastVideoMs && this.lastVideoMs - t < 300) t = this.lastVideoMs;
      this.lastVideoMs = t;
      return durationMs > 0 ? Math.min(t, durationMs) : t;
    }
    return this.clock.position();
  }

  /** Position on the lyrics timeline (raw position minus offsets). */
  lyricTime(globalOffsetMs: number): number {
    return this.position() - globalOffsetMs - this.snapshot.sessionOffsetMs;
  }

  /* ------------------------------- Loading ------------------------------ */

  /** Make `track` the current track and fetch its lyrics. Paused at 0:00. */
  open(track: Track): void {
    if (this.snapshot.track?.id === track.id) {
      // Reopened: a key may have been added since, so look for the full song now.
      const { mode, fullSong } = this.snapshot;
      if (mode === 'singalong' && fullSong.status === 'off' && !fullSong.declined) void this.findFullSong(track);
      return;
    }
    this.stopLocal();
    this.resetVideo();
    this.clock.reset(track.durationMs ?? 0);
    this.patch({
      track,
      mode: 'singalong',
      lyrics: { status: 'loading' },
      playing: false,
      durationMs: track.durationMs ?? 0,
      sessionOffsetMs: 0,
      fullSong: { status: 'off' },
    });
    core.recordView(track);
    void this.loadLyrics(track);
    void this.findFullSong(track);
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
      const { mode } = this.snapshot;
      const keep = mode === 'local' || (mode === 'youtube' && this.videoDurationMs > 0);
      const durationMs = keep ? this.snapshot.durationMs : inferDuration(track, lyrics);
      if (mode !== 'local') this.clock.setDuration(durationMs);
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
    this.resetVideo();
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
      fullSong: { status: 'off' },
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
    if (this.snapshot.mode === 'youtube') {
      if (this.snapshot.preview.playing) this.stopPreview();
      if (this.video) this.video.play();
      // Off screen: the player screen starts the video when it opens (see needsVideoScreen).
      else this.videoAutoplay = true;
      return;
    }
    if (this.snapshot.mode === 'local' && this.localPlayer) {
      if (this.snapshot.durationMs && this.position() >= this.snapshot.durationMs - 250) void this.localPlayer.seekTo(0);
      this.localPlayer.play();
      return;
    }
    if (this.snapshot.preview.playing) this.stopPreview();
    this.clock.play();
  }

  pause(): void {
    if (this.snapshot.mode === 'youtube') {
      this.videoAutoplay = false;
      this.video?.pause();
      return;
    }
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
    if (this.snapshot.mode === 'youtube') {
      this.videoClock = { ...this.videoClock, timeMs: clamped, sampledAt: Date.now() };
      this.lastVideoMs = clamped;
      this.video?.seek(clamped);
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
    this.resetVideo();
    this.clock.reset(0);
    this.store.setState(INITIAL);
  }

  /* ------------------------------ Full songs ---------------------------- */

  /** True when the full song can only start from the lyrics screen (the YouTube player isn't on screen). */
  needsVideoScreen(): boolean {
    return this.snapshot.mode === 'youtube' && this.video === null;
  }

  /** Looks the track up on YouTube and switches to the full song when one fits. */
  private async findFullSong(track: Track, explicit = false): Promise<void> {
    const settings = core.settings.getState();
    if (track.source === 'local' || track.source === 'external') return;
    const known = core.youtubeMatchFor(track.id);
    const usable = known?.videoId && !this.failedVideos.has(known.videoId) ? known : undefined;
    if (!explicit && (!settings.fullSongs || (!core.youtube.hasKey && !usable))) return;
    this.videoAbort?.abort();
    const controller = new AbortController();
    this.videoAbort = controller;
    const stale = () => controller.signal.aborted || this.snapshot.track?.id !== track.id;
    this.patch({ fullSong: { status: 'searching' } });
    try {
      const match = await core.findYouTubeVideo(track, { signal: controller.signal });
      if (stale()) return;
      if (!match?.videoId || this.failedVideos.has(match.videoId)) {
        this.patch({ fullSong: { status: 'none' } });
        if (explicit) showToast('No full song found on YouTube', 'info');
        return;
      }
      this.startVideo(match);
    } catch (err) {
      if (stale() || isAbortError(err)) return;
      this.reportYouTubeError(err, explicit);
    }
  }

  private reportYouTubeError(err: unknown, explicit: boolean) {
    const code = err instanceof YouTubeError ? err.code : 'network';
    const message = youTubeErrorMessage(code);
    // Without a key Lyrix stays quietly in sing-along mode.
    if (code === 'no_key' && !explicit) {
      this.patch({ fullSong: { status: 'off' } });
      return;
    }
    this.patch({ fullSong: { status: 'error', message } });
    if (explicit || (['quota', 'invalid_key', 'api_disabled'].includes(code) && !this.announced.has(code))) {
      this.announced.add(code);
      showToast(message, 'info');
    }
  }

  /** Switch the current track to the YouTube video. The player screen mounts the player. */
  private startVideo(match: YouTubeMatch, options: { startMs?: number; autoplay?: boolean } = {}) {
    if (!match.videoId) return;
    const fromClock = this.snapshot.mode === 'singalong' ? this.clock.position() : 0;
    const wasPlaying = this.snapshot.mode === 'singalong' && this.clock.playing;
    this.clock.pause();
    this.video = null;
    this.videoDurationMs = match.durationMs ?? 0;
    this.videoClock = { timeMs: options.startMs ?? fromClock, sampledAt: Date.now(), playing: false };
    this.videoAutoplay = options.autoplay ?? true;
    if (wasPlaying) this.videoAutoplay = true;
    this.patch({
      mode: 'youtube',
      playing: false,
      durationMs: match.durationMs ?? this.snapshot.durationMs,
      fullSong: { status: 'ready', videoId: match.videoId, title: match.title, channel: match.channel, manual: match.manual },
    });
  }

  /** Stop the video and go back to the sing-along clock (paused) at the same spot. */
  private fallbackToClock(fullSong: FullSongState) {
    const positionMs = this.snapshot.mode === 'youtube' ? this.position() : 0;
    this.video?.pause();
    this.video = null;
    this.videoClock = { timeMs: 0, sampledAt: 0, playing: false };
    this.videoAutoplay = false;
    this.videoDurationMs = 0;
    const { track, lyrics } = this.snapshot;
    const durationMs = inferDuration(track, lyrics.status === 'ready' ? lyrics.lyrics : null);
    this.clock.reset(durationMs);
    if (positionMs > 0) this.clock.seek(Math.min(positionMs, durationMs || positionMs));
    this.patch({ mode: 'singalong', playing: false, durationMs, fullSong });
  }

  private resetVideo() {
    this.videoAbort?.abort();
    this.videoAbort = null;
    this.video?.pause();
    this.video = null;
    this.videoClock = { timeMs: 0, sampledAt: 0, playing: false };
    this.videoAutoplay = false;
    this.videoDurationMs = 0;
  }

  /** Play the full song for the current track (searching YouTube if needed). */
  playFullSong(): void {
    const track = this.snapshot.track;
    if (!track || this.snapshot.mode === 'youtube') return;
    const known = core.youtubeMatchFor(track.id);
    if (known?.videoId && !this.failedVideos.has(known.videoId)) this.startVideo(known);
    else void this.findFullSong(track, true);
  }

  /** Back to sing-along for this track (the video is remembered). */
  singAlongInstead(): void {
    if (this.snapshot.mode === 'youtube') this.fallbackToClock({ status: 'off', declined: true });
  }

  /** Searches again and plays a different video than the current one. */
  async findAnotherVideo(): Promise<void> {
    const track = this.snapshot.track;
    if (!track || track.source === 'local' || track.source === 'external') return;
    const current = this.snapshot.fullSong.status === 'ready' ? this.snapshot.fullSong.videoId : null;
    this.videoAbort?.abort();
    const controller = new AbortController();
    this.videoAbort = controller;
    try {
      const country = core.settings.getState().country;
      const videos = await core.youtube.search(youtubeQuery(track), { signal: controller.signal, maxResults: 10 });
      if (controller.signal.aborted || this.snapshot.track?.id !== track.id) return;
      const candidates = videos.filter((v) => v.id !== current && !this.failedVideos.has(v.id));
      const best =
        pickBestVideo(track, candidates, country) ??
        candidates
          .map((v) => ({ v, score: scoreVideoMatch(track, v, country) }))
          .filter((c) => c.score >= 0)
          .sort((a, b) => b.score - a.score)[0]?.v ??
        null;
      if (!best) {
        showToast('No other video found for this song', 'info');
        return;
      }
      const match: YouTubeMatch = { videoId: best.id, title: best.title, channel: best.channel, durationMs: best.durationMs, matchedAt: Date.now() };
      core.youtubeMatches.setState((m) => rememberMatch(m, track.id, match));
      this.startVideo(match, { startMs: 0, autoplay: true });
      showToast('Playing another video', 'refresh');
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err)) return;
      this.reportYouTubeError(err, true);
    }
  }

  /** Plays a pasted YouTube link for the current track (remembered). Throws on a bad link. */
  useYouTubeLink(input: string): void {
    const track = this.snapshot.track;
    if (!track) return;
    const match = core.setYouTubeLink(track, input);
    this.failedVideos.delete(match.videoId!);
    this.videoAbort?.abort();
    this.startVideo(match, { startMs: 0, autoplay: true });
  }

  /* ---- Called by the on-screen YouTube player ---- */

  /** Where the player that is about to mount should start, and whether it plays right away. */
  takeVideoStart(): { startMs: number; autoplay: boolean } {
    const startMs = this.position();
    const autoplay = this.videoAutoplay;
    this.videoAutoplay = false;
    return { startMs, autoplay };
  }

  attachVideo(bridge: VideoBridge): void {
    this.video = bridge;
  }

  /** The player left the screen: it stops, and the position is kept for the next one. */
  detachVideo(bridge: VideoBridge): void {
    if (this.video !== bridge) return;
    this.video = null;
    if (this.snapshot.mode !== 'youtube') return;
    this.videoClock = { timeMs: this.position(), sampledAt: Date.now(), playing: false };
    if (this.snapshot.playing) this.patch({ playing: false });
  }

  /** Events count only while a player is on screen (late events from a closed one are ignored). */
  private get videoLive(): boolean {
    return this.snapshot.mode === 'youtube' && this.video !== null;
  }

  onVideoReady(durationMs: number): void {
    if (!this.videoLive || durationMs <= 0) return;
    this.videoDurationMs = Math.round(durationMs);
    if (Math.abs(this.snapshot.durationMs - this.videoDurationMs) > 500) this.patch({ durationMs: this.videoDurationMs });
  }

  /**
   * `at` is when the player read its time (Date.now() inside the WebView, the
   * same clock as here): using it instead of the arrival time takes the
   * WebView→app message delay out of the lyrics.
   */
  onVideoTime(timeMs: number, playing: boolean, durationMs?: number, at?: number): void {
    if (!this.videoLive) return;
    this.videoClock = { timeMs, sampledAt: sampledAt(at), playing };
    if (durationMs && !this.videoDurationMs) this.onVideoReady(durationMs);
    if (this.snapshot.playing !== playing) this.patch({ playing });
  }

  /** YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued. */
  onVideoState(state: number, timeMs: number, durationMs?: number, at?: number): void {
    if (!this.videoLive) return;
    if (state === 1 || state === 2 || state === 0) {
      const playing = state === 1;
      if (playing && this.snapshot.preview.playing) this.stopPreview();
      this.onVideoTime(timeMs, playing, durationMs, at);
    } else if (state === 3) {
      // Buffering: hold the lyrics where they are.
      this.videoClock = { timeMs, sampledAt: sampledAt(at), playing: false };
    }
  }

  onVideoError(code: number): void {
    const { fullSong, track } = this.snapshot;
    if (!this.videoLive || fullSong.status !== 'ready' || !track) return;
    const message = youtubePlayerErrorMessage(code);
    if (code !== -1) {
      this.failedVideos.add(fullSong.videoId);
      if (!fullSong.manual) core.clearYouTubeMatch(track.id);
    }
    showToast(message, 'info');
    this.fallbackToClock({ status: 'error', message });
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
    if (this.snapshot.mode === 'youtube') this.pause();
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
