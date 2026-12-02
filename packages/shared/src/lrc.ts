import type { LyricLine } from './types';

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const META_TAG = /^\[([a-z]+):(.*)\]$/i;

export interface ParsedLrc {
  lines: LyricLine[];
  meta: Record<string, string>;
  /** Offset declared by an `[offset:+/-ms]` tag, already applied to `lines`. */
  offsetMs: number;
}

/**
 * Parse LRC text (as returned by LRCLIB or embedded in files).
 * Supports multiple timestamps per line, `[mm:ss]`, `[mm:ss.xx]`,
 * `[mm:ss.xxx]`, `[mm:ss:xx]` and the `[offset:]` tag. Enhanced word-level
 * `<mm:ss.xx>` tags are stripped.
 */
export function parseLrc(input: string): ParsedLrc {
  const meta: Record<string, string> = {};
  const lines: LyricLine[] = [];

  for (const rawLine of input.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const stamps: number[] = [];
    let lastIndex = 0;
    TIME_TAG.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TIME_TAG.exec(line)) !== null) {
      if (match.index !== lastIndex) break; // tags must be leading
      const min = Number(match[1]);
      const sec = Number(match[2]);
      const fracRaw = match[3] ?? '0';
      const frac = Number(fracRaw.padEnd(3, '0').slice(0, 3));
      stamps.push(min * 60_000 + sec * 1000 + frac);
      lastIndex = TIME_TAG.lastIndex;
    }

    if (stamps.length === 0) {
      const metaMatch = META_TAG.exec(line);
      if (metaMatch) meta[metaMatch[1]!.toLowerCase()] = metaMatch[2]!.trim();
      continue;
    }

    const text = line
      .slice(lastIndex)
      .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    for (const time of stamps) lines.push({ time, text });
  }

  const offsetMs = Number.parseInt(meta.offset ?? '0', 10) || 0;
  // LRC spec: positive offset shifts lyrics *earlier*.
  const shifted = offsetMs === 0 ? lines : lines.map((l) => ({ ...l, time: Math.max(0, l.time - offsetMs) }));
  shifted.sort((a, b) => a.time - b.time);
  return { lines: shifted, meta, offsetMs };
}

/** Serialise lines back to LRC (used for "copy synced lyrics"). */
export function toLrc(lines: LyricLine[]): string {
  return lines
    .map((l) => {
      const totalCs = Math.round(l.time / 10);
      const mm = Math.floor(totalCs / 6000);
      const ss = Math.floor((totalCs % 6000) / 100);
      const cs = totalCs % 100;
      return `[${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}]${l.text}`;
    })
    .join('\n');
}

/**
 * Index of the line that should be highlighted at `timeMs`, or -1 before the
 * first line. Binary search — called every animation frame.
 */
export function findActiveLine(lines: readonly LyricLine[], timeMs: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid]!.time <= timeMs) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Progress (0..1) through the active line, for karaoke-style fills.
 * The last line is assumed to last 4 s, or until `durationMs`.
 */
export function lineProgress(lines: readonly LyricLine[], index: number, timeMs: number, durationMs?: number): number {
  if (index < 0 || index >= lines.length) return 0;
  const start = lines[index]!.time;
  const next = lines[index + 1];
  const end = next ? next.time : Math.min(start + 4000, durationMs ?? start + 4000);
  if (end <= start) return 1;
  return Math.min(1, Math.max(0, (timeMs - start) / (end - start)));
}

/** True when a line is an instrumental gap marker (empty or ♪ only). */
export function isGapLine(line: LyricLine): boolean {
  return line.text === '' || /^[♪♫♬\s]+$/.test(line.text);
}

/** Plain text from synced lines (gap lines become blank lines). */
export function plainFromSynced(lines: readonly LyricLine[]): string {
  return lines.map((l) => (isGapLine(l) ? '' : l.text)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
