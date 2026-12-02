/**
 * A virtual clock for "sing-along" mode: lyrics scroll in real time over the
 * full song length while the music plays elsewhere (Spotify, radio, a vinyl).
 * When real audio is available (local files, previews) the platform drives
 * the position from the audio element instead and this clock is bypassed.
 */
export interface ClockState {
  playing: boolean;
  /** Position (ms) at the moment of the last state change. */
  anchorPosition: number;
  /** Timestamp (ms, from `now()`) of the last state change. */
  anchorTime: number;
  durationMs: number;
  rate: number;
}

export class PlaybackClock {
  private state: ClockState;
  private listeners = new Set<(s: ClockState) => void>();

  constructor(
    durationMs = 0,
    private now: () => number = () =>
      typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now(),
  ) {
    this.state = { playing: false, anchorPosition: 0, anchorTime: this.now(), durationMs, rate: 1 };
  }

  get playing(): boolean {
    return this.state.playing;
  }

  get durationMs(): number {
    return this.state.durationMs;
  }

  /** Current position in ms, clamped to [0, duration]. Cheap: call per frame. */
  position(): number {
    const { playing, anchorPosition, anchorTime, durationMs, rate } = this.state;
    const pos = playing ? anchorPosition + (this.now() - anchorTime) * rate : anchorPosition;
    if (durationMs > 0 && pos >= durationMs) return durationMs;
    return Math.max(0, pos);
  }

  /** True once a playing clock has run past the end. */
  ended(): boolean {
    return this.state.durationMs > 0 && this.position() >= this.state.durationMs;
  }

  private commit(patch: Partial<ClockState>) {
    this.state = { ...this.state, anchorPosition: this.position(), anchorTime: this.now(), ...patch };
    for (const l of this.listeners) l(this.state);
  }

  play(): void {
    if (this.state.playing) return;
    if (this.ended()) this.commit({ anchorPosition: 0, playing: true });
    else this.commit({ playing: true });
  }

  pause(): void {
    if (!this.state.playing) return;
    this.commit({ playing: false });
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(ms: number): void {
    const max = this.state.durationMs > 0 ? this.state.durationMs : Number.POSITIVE_INFINITY;
    this.commit({ anchorPosition: Math.min(Math.max(0, ms), max) });
  }

  nudge(deltaMs: number): void {
    this.seek(this.position() + deltaMs);
  }

  setDuration(ms: number): void {
    this.commit({ durationMs: Math.max(0, ms) });
  }

  reset(durationMs = this.state.durationMs): void {
    this.state = { playing: false, anchorPosition: 0, anchorTime: this.now(), durationMs, rate: 1 };
    for (const l of this.listeners) l(this.state);
  }

  subscribe(listener: (s: ClockState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
