import { describe, expect, it } from 'vitest';
import { formatRelative, formatTime, formatTotalDuration, guessFromFilename } from '../src/format';
import { PlaybackClock } from '../src/playback';
import { hydrateSettings } from '../src/store';

describe('PlaybackClock', () => {
  it('advances only while playing and clamps to duration', () => {
    let now = 0;
    const clock = new PlaybackClock(10_000, () => now);
    expect(clock.position()).toBe(0);
    clock.play();
    now = 2500;
    expect(clock.position()).toBe(2500);
    clock.pause();
    now = 6000;
    expect(clock.position()).toBe(2500);
    clock.seek(9000);
    clock.play();
    now = 20_000;
    expect(clock.position()).toBe(10_000);
    expect(clock.ended()).toBe(true);
    clock.pause();
    clock.play(); // restarts from the beginning once ended
    expect(clock.position()).toBe(0);
  });

  it('notifies listeners on state changes', () => {
    const clock = new PlaybackClock(1000, () => 0);
    const seen: boolean[] = [];
    clock.subscribe((s) => seen.push(s.playing));
    clock.toggle();
    clock.toggle();
    expect(seen).toEqual([true, false]);
  });
});

describe('format', () => {
  it('formats times', () => {
    expect(formatTime(185_000)).toBe('3:05');
    expect(formatTime(3_725_000)).toBe('1:02:05');
    expect(formatTime(undefined)).toBe('0:00');
    expect(formatTotalDuration(42 * 60_000)).toBe('42 min');
    expect(formatTotalDuration(72 * 60_000)).toBe('1 hr 12 min');
    expect(formatRelative(1000, 1000 + 5 * 60_000)).toBe('5 min ago');
  });

  it('guesses artist and title from file names', () => {
    expect(guessFromFilename('03 - Radio Ghosts - Slow Signal.mp3')).toEqual({ artist: 'Radio Ghosts', title: 'Slow Signal' });
    expect(guessFromFilename('just_a_title.flac')).toEqual({ title: 'just a title' });
  });
});

describe('settings hydration', () => {
  it('fills defaults and rejects bad values', () => {
    const s = hydrateSettings({ theme: 'neon', lyricSize: 'large', country: 'gbr', lyricOffsetMs: 'x' });
    expect(s.theme).toBe('system');
    expect(s.lyricSize).toBe('large');
    expect(s.country).toBe('US');
    expect(s.lyricOffsetMs).toBe(0);
  });
});
