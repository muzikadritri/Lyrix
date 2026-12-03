/**
 * Word-by-word karaoke timing.
 *
 * Synced lyrics (LRCLIB) usually time only the start of each line. Filling a
 * line evenly until the next one starts runs through the pauses between
 * lines, so the fill trails the singer. This module times each word instead:
 *
 * - Enhanced LRC (`<mm:ss.xx>` word tags) gives exact word times: used as is.
 * - Otherwise the song's own pace (milliseconds per syllable, measured from
 *   its line timings) estimates how long each line is sung, and the words
 *   share that time by their syllable counts. A line followed by a pause
 *   finishes filling when it's sung, not when the next line starts.
 */
import { isGapLine, lineProgress } from './lrc';
import type { LyricLine } from './types';

/** One timed piece of a line: a word (or syllable) and the characters it covers. */
export interface KaraokePiece {
  /** When the piece starts and ends being sung (ms on the lyrics timeline). */
  start: number;
  end: number;
  /** Characters of the line's text it covers: `from` inclusive, `to` exclusive. */
  from: number;
  to: number;
}

/** Per line: its pieces, or null for instrumental gaps (they keep the line's time progress). */
export type KaraokeTimeline = (KaraokePiece[] | null)[];

/** How long the last line is assumed to last when nothing follows it. */
const LAST_LINE_MS = 4000;
const DEFAULT_MS_PER_SYLLABLE = 300;
/** Time a line takes beyond its syllables (the first onset, the last note's tail). */
const LINE_TAIL_MS = 250;

const CJK_CLASS = '\\u3040-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff\\uac00-\\ud7af';
const CJK = new RegExp(`[${CJK_CLASS}]`);
/** A CJK character (one syllable each) or a run of other non-space characters, with trailing spaces. */
const TOKEN = new RegExp(`[${CJK_CLASS}]\\s*|[^\\s${CJK_CLASS}]+\\s*`, 'g');
// Plain character classes only (no Unicode property escapes), so Hermes on the phones runs them too.
const VOWEL_GROUPS = /[aeiouyäöüàáâãåæèéêëìíîïòóôõøùúûýÿœаеёиоуыэюяіїєαεηιουωάέήίόύώ]+/g;
const PUNCTUATION = /[\s.,!?¡¿;:'"’‘“”„«»()[\]{}\-–—…/\\&*#@%+=~`^|<>_]/g;

/** Rough syllable count of one word, language-neutral (vowel groups; CJK: one per character). */
export function syllableCount(word: string): number {
  const w = word.trim().toLowerCase();
  if (!w) return 0;
  if (CJK.test(w)) return [...w].filter((c) => CJK.test(c)).length || 1;
  const letters = w.replace(PUNCTUATION, '');
  if (!letters) return 0; // punctuation only: "-", "…"
  if (/^\d+$/.test(letters)) return Math.min(4, letters.length);
  const groups = (letters.match(VOWEL_GROUPS) ?? []).length;
  if (groups) return groups;
  // Scripts without these vowels (Arabic, Hebrew, Hindi, Thai, …): about one syllable per three letters.
  return /[a-z]/.test(letters) ? 1 : Math.max(1, Math.round([...letters].length / 3));
}

interface Token {
  from: number;
  to: number;
  weight: number;
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(text)) !== null) {
    tokens.push({ from: m.index, to: m.index + m[0].length, weight: syllableCount(m[0]) });
  }
  if (tokens.length) {
    tokens[0]!.from = 0;
    tokens[tokens.length - 1]!.to = text.length;
  }
  return tokens;
}

function lineSyllables(text: string): number {
  return tokenize(text).reduce((s, t) => s + t.weight, 0);
}

/**
 * The song's singing pace in ms per syllable. Consecutive lines start one
 * sung line (plus a breath) apart, so the lower part of `gap / syllables`
 * over the song is its pace; lines followed by long pauses fall above it.
 */
export function songPace(lines: readonly LyricLine[]): number {
  const samples: number[] = [];
  for (let i = 0; i + 1 < lines.length; i++) {
    const a = lines[i]!;
    const b = lines[i + 1]!;
    if (isGapLine(a) || isGapLine(b)) continue;
    const syllables = lineSyllables(a.text);
    const gap = b.time - a.time;
    if (syllables < 3 || gap <= 0 || gap > 15_000) continue;
    samples.push((gap - LINE_TAIL_MS) / syllables);
  }
  if (samples.length < 4) return DEFAULT_MS_PER_SYLLABLE;
  samples.sort((x, y) => x - y);
  return Math.min(650, Math.max(120, samples[Math.floor(samples.length * 0.35)]!));
}

/** Pieces for a line with enhanced LRC word times. */
function piecesFromWords(line: LyricLine, nextStart: number, pace: number): KaraokePiece[] {
  const words = line.words!;
  return words.map((w, i) => {
    const next = words[i + 1];
    const to = next ? next.at : line.text.length;
    let end: number;
    if (next) end = next.time;
    else if (line.end !== undefined) end = line.end;
    else end = w.time + syllableCount(line.text.slice(w.at, to)) * pace + LINE_TAIL_MS;
    end = Math.min(end, Math.max(nextStart, w.time));
    return { start: w.time, end: Math.max(end, w.time), from: i === 0 ? 0 : w.at, to };
  });
}

/** Pieces for a line timed only at its start: words share the estimated sung time by syllables. */
function estimatePieces(line: LyricLine, nextStart: number, pace: number): KaraokePiece[] {
  const tokens = tokenize(line.text);
  const weight = tokens.reduce((s, t) => s + t.weight, 0);
  const gap = Math.max(0, nextStart - line.time);
  if (!tokens.length || weight === 0) return [{ start: line.time, end: line.time + gap, from: 0, to: line.text.length }];
  const estimate = weight * pace + LINE_TAIL_MS;
  // Sung right up to the next line (or a held last note): fill until it starts.
  // Followed by a real pause: finish when the line is sung.
  const sung = gap <= estimate * 1.35 ? gap : Math.max(Math.min(gap, 300), estimate);
  let t = line.time;
  return tokens.map((token) => {
    const start = t;
    t += (sung * token.weight) / weight;
    return { start, end: t, from: token.from, to: token.to };
  });
}

/**
 * Times every word of the synced lines. Build it once per lyrics (and
 * duration), then read it every frame with `karaokeProgress`.
 */
export function karaokeTimeline(lines: readonly LyricLine[], durationMs?: number): KaraokeTimeline {
  const pace = songPace(lines);
  return lines.map((line, i) => {
    if (isGapLine(line)) return null;
    const next = lines[i + 1];
    const nextStart = next ? next.time : Math.max(line.time, Math.min(line.time + LAST_LINE_MS, durationMs || Infinity));
    return line.words?.length ? piecesFromWords(line, nextStart, pace) : estimatePieces(line, nextStart, pace);
  });
}

/** How far (0..1) a piece is filled at `timeMs`. */
export function pieceFill(piece: KaraokePiece, timeMs: number): number {
  if (timeMs < piece.start) return 0;
  if (timeMs >= piece.end) return 1;
  return (timeMs - piece.start) / (piece.end - piece.start);
}

/**
 * Share (0..1) of the line's characters sung at `timeMs`: the karaoke fill.
 * Instrumental gap lines return their time progress (for the breathing dots).
 */
export function karaokeProgress(
  timeline: KaraokeTimeline,
  lines: readonly LyricLine[],
  index: number,
  timeMs: number,
  durationMs?: number,
): number {
  const pieces = timeline[index];
  if (!pieces) return lineProgress(lines, index, timeMs, durationMs);
  const length = lines[index]?.text.length ?? 0;
  if (!length) return 1;
  let chars = 0;
  for (const piece of pieces) {
    if (timeMs < piece.start) break;
    const fill = pieceFill(piece, timeMs);
    chars = piece.from + (piece.to - piece.from) * fill;
    if (fill < 1) break;
  }
  return Math.min(1, chars / length);
}
