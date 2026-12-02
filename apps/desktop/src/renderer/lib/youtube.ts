/**
 * Full-length playback through YouTube's official embedded player.
 *
 * Rules this module keeps (YouTube API Terms / Required Minimum Functionality):
 *  - only the official IFrame Player API; audio is never downloaded or extracted
 *  - the player stays visible (>= 200×200 CSS px) while it plays; see VideoHost
 *  - no ad blocking, no audio-only background playback
 *
 * `FakeYouTubePlayer` has the same interface for fixtures mode (demos, CI and
 * screenshots, where youtube.com is unreachable).
 */
import { formatTime, youtubeEmbedUrl, type Track } from '@lyrix/shared';

export type VideoState = 'unstarted' | 'buffering' | 'playing' | 'paused' | 'ended';

export interface VideoEvents {
  onReady: (durationMs: number) => void;
  onState: (state: VideoState) => void;
  onError: (code: number) => void;
}

export interface VideoOptions {
  videoId: string;
  startMs: number;
  autoplay: boolean;
  track: Track;
  /** Best known length before the player reports it. */
  durationHintMs?: number;
  title?: string;
  channel?: string;
  events: VideoEvents;
}

/** What Player needs from a video backend. */
export interface VideoPlayer {
  readonly kind: 'youtube' | 'fake';
  play(): void;
  pause(): void;
  seek(ms: number): void;
  /** Position in ms, interpolated between polls so lyrics move every frame. */
  currentTime(): number;
  duration(): number;
  destroy(): void;
}

/** IFrame player error codes → what to tell the user. */
export function videoErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'YouTube could not load this video (bad video id).';
    case 5:
      return "This video can't play in the YouTube player here.";
    case 100:
      return 'This YouTube video was removed or made private.';
    case 101:
    case 150:
      return "The video's owner doesn't allow it to play outside YouTube.";
    case 152:
    case 153:
      return 'The YouTube player refused to load here (player configuration error).';
    default:
      return `YouTube couldn't play this video (error ${code}).`;
  }
}

/* ------------------------------ IFrame API ------------------------------- */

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
  Player: new (
    el: HTMLElement | string,
    options: {
      host?: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
        onError?: (e: { data: number; target: YTPlayer }) => void;
      };
    },
  ) => YTPlayer;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const IFRAME_API = 'https://www.youtube.com/iframe_api';
let apiPromise: Promise<YTNamespace> | null = null;

function loadIframeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = IFRAME_API;
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error('The YouTube player could not be loaded. Check your connection.'));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

const YT_STATE: Record<number, VideoState> = { [-1]: 'unstarted', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'unstarted' };

/** Smooths a sampled clock: interpolates while playing, never jitters backwards. */
class SampledClock {
  private sampleMs = 0;
  private sampledAt = performance.now();
  private playing = false;
  private last = 0;

  sample(ms: number, playing: boolean) {
    this.sampleMs = ms;
    this.sampledAt = performance.now();
    this.playing = playing;
  }

  jump(ms: number) {
    this.sample(ms, this.playing);
    this.last = ms;
  }

  setPlaying(playing: boolean) {
    this.sample(this.now(), playing);
  }

  now(): number {
    const raw = this.playing ? this.sampleMs + Math.min(1500, performance.now() - this.sampledAt) : this.sampleMs;
    // Small backwards corrections (poll jitter) are absorbed; real seeks pass.
    if (raw < this.last && this.last - raw < 350 && this.playing) return this.last;
    this.last = raw;
    return raw;
  }
}

export class YouTubeIframePlayer implements VideoPlayer {
  readonly kind = 'youtube' as const;
  private yt: YTPlayer | null = null;
  private iframe: HTMLIFrameElement;
  private poll: ReturnType<typeof setInterval> | null = null;
  private clock = new SampledClock();
  private durationMs: number;
  private destroyed = false;
  private pending: (() => void)[] = [];

  constructor(container: HTMLElement, private options: VideoOptions) {
    this.durationMs = options.durationHintMs ?? 0;
    this.clock.jump(options.startMs);
    // We create the <iframe> ourselves so the referrer policy applies to the
    // very first request (YouTube answers error 153 without a referrer).
    // The URL carries the player vars: youtube-nocookie host, enablejsapi,
    // playsinline, rel=0 and our origin.
    const iframe = document.createElement('iframe');
    iframe.className = 'yt-iframe';
    iframe.title = options.title ? `YouTube video player: ${options.title}` : 'YouTube video player';
    iframe.src = youtubeEmbedUrl(options.videoId, { origin: location.origin, autoplay: options.autoplay, startMs: options.startMs });
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
    iframe.setAttribute('frameborder', '0');
    iframe.dataset.testid = 'youtube-iframe';
    container.appendChild(iframe);
    this.iframe = iframe;

    loadIframeApi()
      .then((YT) => {
        if (this.destroyed) return;
        this.yt = new YT.Player(iframe, {
          events: {
            onReady: () => {
              if (this.destroyed) return;
              const d = this.yt?.getDuration() ?? 0;
              if (d > 0) this.durationMs = d * 1000;
              for (const fn of this.pending.splice(0)) fn();
              options.events.onReady(this.durationMs);
              this.startPolling();
            },
            onStateChange: (e) => {
              const state = YT_STATE[e.data];
              if (!state) return;
              this.read(state === 'playing');
              if (state === 'playing') {
                const d = this.yt?.getDuration() ?? 0;
                if (d > 0) this.durationMs = d * 1000;
              }
              options.events.onState(state);
            },
            onError: (e) => options.events.onError(e.data),
          },
        });
      })
      .catch(() => {
        if (!this.destroyed) options.events.onError(-1);
      });
  }

  private whenReady(fn: () => void) {
    if (this.yt && this.poll) fn();
    else this.pending.push(fn);
  }

  private read(playing?: boolean) {
    if (!this.yt) return;
    try {
      const t = this.yt.getCurrentTime() * 1000;
      const isPlaying = playing ?? this.yt.getPlayerState() === 1;
      if (Number.isFinite(t)) this.clock.sample(t, isPlaying);
    } catch {
      // player not ready yet
    }
  }

  private startPolling() {
    this.poll ??= setInterval(() => this.read(), 200);
  }

  play() {
    this.whenReady(() => this.yt?.playVideo());
  }

  pause() {
    this.clock.setPlaying(false);
    this.whenReady(() => this.yt?.pauseVideo());
  }

  seek(ms: number) {
    this.clock.jump(ms);
    this.whenReady(() => this.yt?.seekTo(ms / 1000, true));
  }

  currentTime() {
    return this.clock.now();
  }

  duration() {
    return this.durationMs;
  }

  destroy() {
    this.destroyed = true;
    if (this.poll) clearInterval(this.poll);
    try {
      this.yt?.destroy();
    } catch {
      // already gone
    }
    this.iframe.remove();
  }
}

/* --------------------------- Fixtures stand-in ---------------------------- */

const svg = (path: string, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${path}</svg>`;
const ICON_PLAY = svg('<path d="M8 5.5v13l10.5-6.5z"/>');
const ICON_PAUSE = svg('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>');

/**
 * Looks and behaves like the embedded YouTube player (artwork as the
 * "video", red progress bar, title row) with a clock that really ticks.
 * Used only in fixtures mode.
 */
export class FakeYouTubePlayer implements VideoPlayer {
  readonly kind = 'fake' as const;
  private root: HTMLDivElement;
  private anchorPos: number;
  private anchorAt = performance.now();
  private playing = false;
  private durationMs: number;
  private ticker: ReturnType<typeof setInterval>;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private ended = false;
  private starting = 0;
  private els: { fill: HTMLElement; time: HTMLElement; toggle: HTMLElement };

  constructor(container: HTMLElement, private options: VideoOptions) {
    this.anchorPos = options.startMs;
    this.durationMs = options.durationHintMs ?? options.track.durationMs ?? 200_000;
    const { track } = options;
    const root = document.createElement('div');
    root.className = 'fake-yt';
    root.dataset.testid = 'fake-youtube';
    root.setAttribute('role', 'img');
    root.setAttribute('aria-label', 'YouTube player (demo)');
    const title = options.title ?? track.title;
    const channel = options.channel ?? `${track.artist} - Topic`;
    root.innerHTML = `
      <div class="fake-yt-video"><div class="fake-yt-vignette"></div></div>
      <div class="fake-yt-top">
        <span class="fake-yt-avatar"></span>
        <span class="fake-yt-titles"><b></b><i></i></span>
      </div>
      <div class="fake-yt-bottom">
        <div class="fake-yt-progress"><div class="fake-yt-fill"></div></div>
        <div class="fake-yt-controls">
          <span class="fake-yt-toggle">${ICON_PLAY}</span>
          <span class="fake-yt-time">0:00 / 0:00</span>
          <span class="fake-yt-logo">${svg('<rect x="1" y="5" width="22" height="14" rx="4" fill="#FF0033"/><path d="M10 9v6l5-3z" fill="#fff"/>', 20)}<b>YouTube</b></span>
        </div>
      </div>`;
    if (track.artworkUrl) {
      const img = document.createElement('img');
      img.className = 'fake-yt-art';
      img.alt = '';
      img.src = track.artworkUrl;
      root.querySelector('.fake-yt-video')!.prepend(img);
    }
    root.querySelector('.fake-yt-avatar')!.textContent = channel.charAt(0);
    root.querySelector('.fake-yt-titles b')!.textContent = title;
    root.querySelector('.fake-yt-titles i')!.textContent = channel;
    // Like the real player: click the video to play or pause.
    root.addEventListener('click', () => (this.playing || this.starting ? this.pause() : this.play()));
    container.appendChild(root);
    this.root = root;
    this.els = {
      fill: root.querySelector('.fake-yt-fill')!,
      time: root.querySelector('.fake-yt-time')!,
      toggle: root.querySelector('.fake-yt-toggle')!,
    };
    this.ticker = setInterval(() => this.tick(), 250);
    // A real player needs a moment to load; so does the fake.
    this.later(350, () => {
      options.events.onReady(this.durationMs);
      if (options.autoplay) this.play();
      this.render();
    });
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(setTimeout(fn, ms));
  }

  private tick() {
    if (this.playing && this.currentTime() >= this.durationMs) {
      this.anchorPos = this.durationMs;
      this.playing = false;
      this.ended = true;
      this.options.events.onState('ended');
    }
    this.render();
  }

  private render() {
    const t = this.currentTime();
    this.els.fill.style.transform = `scaleX(${this.durationMs ? Math.min(1, t / this.durationMs) : 0})`;
    this.els.time.textContent = `${formatTime(t)} / ${formatTime(this.durationMs)}`;
    this.els.toggle.innerHTML = this.playing ? ICON_PAUSE : ICON_PLAY;
    this.root.classList.toggle('is-playing', this.playing);
  }

  play() {
    if (this.playing || this.starting) return;
    if (this.ended) {
      this.anchorPos = 0;
      this.ended = false;
    }
    this.anchorAt = performance.now();
    this.options.events.onState('buffering');
    const token = (this.starting = performance.now());
    this.later(120, () => {
      if (this.starting !== token) return;
      this.starting = 0;
      this.anchorAt = performance.now();
      this.playing = true;
      this.options.events.onState('playing');
      this.render();
    });
  }

  pause() {
    if (this.starting) {
      this.starting = 0;
      this.options.events.onState('paused');
      return;
    }
    if (!this.playing) return;
    this.anchorPos = this.currentTime();
    this.playing = false;
    this.options.events.onState('paused');
    this.render();
  }

  seek(ms: number) {
    this.anchorPos = Math.max(0, Math.min(ms, this.durationMs));
    this.anchorAt = performance.now();
    this.ended = false;
    this.render();
  }

  currentTime() {
    return this.playing ? Math.min(this.durationMs, this.anchorPos + (performance.now() - this.anchorAt)) : this.anchorPos;
  }

  duration() {
    return this.durationMs;
  }

  destroy() {
    clearInterval(this.ticker);
    for (const t of this.timers) clearTimeout(t);
    this.root.remove();
  }
}

export function createVideoPlayer(container: HTMLElement, options: VideoOptions, fake: boolean): VideoPlayer {
  return fake ? new FakeYouTubePlayer(container, options) : new YouTubeIframePlayer(container, options);
}
