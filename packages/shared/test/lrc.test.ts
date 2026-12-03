import { describe, expect, it } from 'vitest';
import { findActiveLine, isGapLine, lineProgress, parseLrc, plainFromSynced, toLrc } from '../src/lrc';

describe('parseLrc', () => {
  it('parses standard timestamps and metadata', () => {
    const { lines, meta } = parseLrc('[ti:Song]\n[ar:Someone]\n[00:01.50]First\n[00:03.25]Second\n[01:02.003]Third');
    expect(meta).toEqual({ ti: 'Song', ar: 'Someone' });
    expect(lines).toEqual([
      { time: 1500, text: 'First' },
      { time: 3250, text: 'Second' },
      { time: 62003, text: 'Third' },
    ]);
  });

  it('expands lines with multiple timestamps and sorts them', () => {
    const { lines } = parseLrc('[00:10.00][00:30.00]Chorus\n[00:20.00]Verse');
    expect(lines.map((l) => [l.time, l.text])).toEqual([
      [10000, 'Chorus'],
      [20000, 'Verse'],
      [30000, 'Chorus'],
    ]);
  });

  it('applies the offset tag (positive = earlier)', () => {
    const { lines, offsetMs } = parseLrc('[offset:+500]\n[00:02.00]Line');
    expect(offsetMs).toBe(500);
    expect(lines[0]!.time).toBe(1500);
  });

  it('keeps enhanced word timing out of the text, as words, and keeps blank gap lines', () => {
    const { lines } = parseLrc('[00:01.00]<00:01.00>Hello <00:01.50>world<00:02.20>\n[00:04.00]');
    expect(lines).toEqual([
      {
        time: 1000,
        text: 'Hello world',
        words: [
          { time: 1000, at: 0 },
          { time: 1500, at: 6 },
        ],
        end: 2200,
      },
      { time: 4000, text: '' },
    ]);
  });

  it('keeps syllable pieces inside a word and moves word times with repeats and offsets', () => {
    const { lines } = parseLrc('[offset:+100]\n[00:10.00][00:30.00]<00:10.00>Hel<00:10.30>lo  <00:10.60> there');
    expect(lines[0]).toEqual({ time: 9900, text: 'Hello there', words: [{ time: 9900, at: 0 }, { time: 10200, at: 3 }, { time: 10500, at: 6 }] });
    expect(lines[1]!.words!.map((w) => w.time)).toEqual([29900, 30200, 30500]);
  });

  it('handles CRLF and [mm:ss] without fraction', () => {
    const { lines } = parseLrc('[00:05]A\r\n[00:07:50]B\r\n');
    expect(lines).toEqual([
      { time: 5000, text: 'A' },
      { time: 7500, text: 'B' },
    ]);
  });

  it('round-trips through toLrc', () => {
    const src = [
      { time: 1230, text: 'One' },
      { time: 65430, text: 'Two' },
    ];
    expect(parseLrc(toLrc(src)).lines).toEqual(src);
  });
});

describe('findActiveLine', () => {
  const lines = [
    { time: 1000, text: 'a' },
    { time: 2000, text: 'b' },
    { time: 3000, text: 'c' },
  ];
  it('returns -1 before the first line', () => expect(findActiveLine(lines, 500)).toBe(-1));
  it('returns the last line whose time has passed', () => {
    expect(findActiveLine(lines, 1000)).toBe(0);
    expect(findActiveLine(lines, 2999)).toBe(1);
    expect(findActiveLine(lines, 99999)).toBe(2);
  });
  it('handles empty input', () => expect(findActiveLine([], 1000)).toBe(-1));

  it('computes karaoke progress within a line', () => {
    expect(lineProgress(lines, 0, 1500)).toBeCloseTo(0.5);
    expect(lineProgress(lines, 2, 5000)).toBeCloseTo(0.5); // last line assumed 4 s
    expect(lineProgress(lines, -1, 0)).toBe(0);
  });
});

describe('gap lines', () => {
  it('detects instrumental markers', () => {
    expect(isGapLine({ time: 0, text: '♪' })).toBe(true);
    expect(isGapLine({ time: 0, text: '' })).toBe(true);
    expect(isGapLine({ time: 0, text: 'words' })).toBe(false);
  });
  it('builds plain text from synced lines', () => {
    expect(plainFromSynced([
      { time: 0, text: 'A' },
      { time: 1, text: '♪' },
      { time: 2, text: '' },
      { time: 3, text: 'B' },
    ])).toBe('A\n\nB');
  });
});
