import { describe, expect, it } from 'vitest';
import { karaokeProgress, karaokeTimeline, pieceFill, songPace, syllableCount } from '../src/karaoke';
import { parseLrc } from '../src/lrc';
import type { LyricLine } from '../src/types';

describe('syllableCount', () => {
  it('counts vowel groups in any Latin or Cyrillic word, CJK by character', () => {
    expect(syllableCount('love')).toBe(2);
    expect(syllableCount('Schmetterling')).toBe(3);
    expect(syllableCount('corazón,')).toBe(3);
    expect(syllableCount('любовь')).toBe(2);
    expect(syllableCount('愛してる')).toBe(4); // one per character
    expect(syllableCount('—')).toBe(0);
    expect(syllableCount('rhythm')).toBe(1);
  });
});

/** Eight-syllable lines every 2.5 s: a steady pace of about 280 ms a syllable. */
const steady: LyricLine[] = [
  { time: 0, text: 'I walk along the river side' },
  { time: 2500, text: 'Looking at the water flow' },
  { time: 5000, text: 'Every single morning light' },
  { time: 7500, text: 'Carries me where I should go' },
  { time: 10_000, text: 'Hold me close' },
  // a long instrumental pause after the short line above
  { time: 20_000, text: '' },
  { time: 30_000, text: 'Final words' },
];

describe('karaoke timeline', () => {
  it('measures the song’s pace from its own line timing', () => {
    const pace = songPace(steady);
    expect(pace).toBeGreaterThan(200);
    expect(pace).toBeLessThan(360);
  });

  it('fills a line followed by a pause while it is sung, not until the next line', () => {
    const timeline = karaokeTimeline(steady);
    const hold = timeline[4]!;
    const end = hold[hold.length - 1]!.end;
    expect(end).toBeLessThan(12_000); // "Hold me close" is sung in about a second, not ten
    expect(karaokeProgress(timeline, steady, 4, 15_000)).toBe(1);
  });

  it('fills lines sung back to back right up to the next line, word by word', () => {
    const timeline = karaokeTimeline(steady);
    const pieces = timeline[0]!;
    expect(pieces.map((p) => steady[0]!.text.slice(p.from, p.to).trim())).toEqual(['I', 'walk', 'along', 'the', 'river', 'side']);
    expect(pieces[pieces.length - 1]!.end).toBe(2500);
    // Halfway through the time, about halfway through the syllables (not the characters).
    const half = karaokeProgress(timeline, steady, 0, 1250);
    expect(half).toBeGreaterThan(0.35);
    expect(half).toBeLessThan(0.65);
    expect(karaokeProgress(timeline, steady, 0, 0)).toBe(0);
    expect(karaokeProgress(timeline, steady, 0, 2499)).toBeGreaterThan(0.99);
  });

  it('keeps instrumental gaps on time progress', () => {
    const timeline = karaokeTimeline(steady);
    expect(timeline[5]).toBeNull();
    expect(karaokeProgress(timeline, steady, 5, 25_000)).toBeCloseTo(0.5);
  });

  it('uses exact word times from enhanced LRC', () => {
    const { lines } = parseLrc('[00:01.00]<00:01.00>Hello <00:01.50>big <00:03.00>world<00:03.40>\n[00:08.00]Next');
    const timeline = karaokeTimeline(lines);
    expect(timeline[0]).toEqual([
      { start: 1000, end: 1500, from: 0, to: 6 },
      { start: 1500, end: 3000, from: 6, to: 10 },
      { start: 3000, end: 3400, from: 10, to: 15 },
    ]);
    expect(karaokeProgress(timeline, lines, 0, 1500)).toBeCloseTo(6 / 15);
    expect(karaokeProgress(timeline, lines, 0, 2250)).toBeCloseTo(8 / 15);
    expect(karaokeProgress(timeline, lines, 0, 5000)).toBe(1);
  });

  it('ends the last line at the track’s end when that comes first', () => {
    const lines: LyricLine[] = [{ time: 1000, text: 'Only line' }];
    const pieces = karaokeTimeline(lines, 2000)[0]!;
    expect(pieces[pieces.length - 1]!.end).toBeLessThanOrEqual(2000);
  });

  it('fills a piece linearly', () => {
    const piece = { start: 100, end: 300, from: 0, to: 4 };
    expect(pieceFill(piece, 50)).toBe(0);
    expect(pieceFill(piece, 200)).toBeCloseTo(0.5);
    expect(pieceFill(piece, 400)).toBe(1);
    expect(pieceFill({ start: 100, end: 100, from: 0, to: 1 }, 100)).toBe(1);
  });
});
