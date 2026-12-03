import {
  findActiveLine,
  gradientFor,
  isGapLine,
  karaokeTimeline,
  lyricSizes,
  pieceFill,
  type LyricLine,
  type Settings,
  type Track,
} from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { Button, IconButton } from '../components/Controls';
import {
  AudioLines,
  Captions,
  Copy,
  FileMusic,
  Maximize2,
  Minimize2,
  Minus,
  MicVocal,
  Play,
  Plus,
  RefreshCw,
  SkipBack,
  SkipForward,
  Type,
  WifiOff,
  X,
} from '../components/Icons';
import { FullSongMenuItems, OpenInButton, SourceBadge } from '../components/FullSong';
import { MenuItem, MenuLabel, MenuSeparator, Popover } from '../components/Overlays';
import { PlayPauseButton } from '../components/PlayerBar';
import { Scrubber } from '../components/Scrubber';
import { AddToPlaylistButton, FavoriteButton } from '../components/TrackActions';
import { copyLyrics } from '../lib/actions';
import { core } from '../lib/core';
import { useFrame } from '../lib/hooks';
import { player, sourceAttr } from '../lib/player';

/* --------------------------------- Helpers -------------------------------- */

function animateScroll(el: HTMLElement, to: number, duration: number, state: { raf: number; programmatic: boolean }) {
  cancelAnimationFrame(state.raf);
  const from = el.scrollTop;
  const delta = to - from;
  if (Math.abs(delta) < 1) return;
  if (duration <= 0) {
    state.programmatic = true;
    el.scrollTop = to;
    requestAnimationFrame(() => (state.programmatic = false));
    return;
  }
  const start = performance.now();
  // easeOutQuart: quick departure, soft landing — like a breath.
  const ease = (t: number) => 1 - Math.pow(1 - t, 4);
  state.programmatic = true;
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    el.scrollTop = from + delta * ease(t);
    if (t < 1) state.raf = requestAnimationFrame(step);
    else state.programmatic = false;
  };
  state.raf = requestAnimationFrame(step);
}

/* ------------------------------ Synced lyrics ----------------------------- */

function SyncedLyrics({
  lines,
  durationMs,
  settings,
  aligned,
  seekable,
}: {
  lines: LyricLine[];
  durationMs: number;
  settings: Settings;
  aligned: boolean;
  seekable: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const lineEls = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(() => (aligned ? findActiveLine(lines, player.lyricTime()) : -1));
  const activeRef = useRef(active);
  const [free, setFree] = useState(false);
  const freeRef = useRef(false);
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollState = useRef({ raf: 0, programmatic: false });
  const firstScroll = useRef(true);

  // Word-by-word karaoke timing, built once per lyrics.
  const timeline = useMemo(() => karaokeTimeline(lines, durationMs), [lines, durationMs]);
  /** Fill last written to each word of the active line (so a frame only touches what changed). */
  const written = useRef<{ line: number; fills: string[] }>({ line: -1, fills: [] });

  useFrame(() => {
    const t = player.lyricTime();
    const idx = findActiveLine(lines, t);
    if (idx !== activeRef.current) {
      activeRef.current = idx;
      setActive(idx);
    }
    const pieces = settings.karaokeFill && idx >= 0 ? timeline[idx] : null;
    const words = pieces ? lineEls.current[idx]?.querySelectorAll<HTMLElement>('.lyric-word') : undefined;
    if (!pieces || !words || words.length !== pieces.length) return;
    if (written.current.line !== idx) written.current = { line: idx, fills: [] };
    const { fills } = written.current;
    pieces.forEach((piece, k) => {
      const fill = `${(pieceFill(piece, t) * 100).toFixed(1)}%`;
      if (fills[k] !== fill) {
        fills[k] = fill;
        words[k]!.style.setProperty('--word-fill', fill);
      }
    });
  }, aligned);

  const scrollToActive = useCallback(
    (instant = false) => {
      const el = container.current;
      if (!el) return;
      const idx = Math.max(0, activeRef.current);
      const line = lineEls.current[idx];
      if (!line) return;
      // Only ever move this scroller (never scrollIntoView, which would also
      // scroll the view and the window). The line's position is measured
      // relative to the scroller itself, and the line is centred in it.
      const top =
        line.offsetParent === el
          ? line.offsetTop
          : line.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      const target = top + line.offsetHeight / 2 - el.clientHeight / 2;
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      animateScroll(el, Math.min(max, Math.max(0, target)), instant ? 0 : 680, scrollState.current);
    },
    [],
  );

  useLayoutEffect(() => {
    if (!aligned || !settings.autoScroll || freeRef.current) return;
    scrollToActive(firstScroll.current);
    firstScroll.current = false;
  }, [active, aligned, settings.autoScroll, settings.lyricSize, scrollToActive]);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const ro = new ResizeObserver(() => !freeRef.current && aligned && scrollToActive(true));
    ro.observe(el);
    return () => ro.disconnect();
  }, [aligned, scrollToActive]);

  useEffect(() => () => {
    cancelAnimationFrame(scrollState.current.raf);
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
  }, []);

  const enterFree = () => {
    if (!aligned) return;
    cancelAnimationFrame(scrollState.current.raf);
    scrollState.current.programmatic = false;
    if (!freeRef.current) {
      freeRef.current = true;
      setFree(true);
    }
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => resync(), 6000);
  };

  const resync = () => {
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    freeRef.current = false;
    setFree(false);
    scrollToActive();
  };

  const size = lyricSizes[settings.lyricSize];

  return (
    <div className="lyrics-scroll-wrap">
      <div
        ref={container}
        className={`lyrics-scroll ${free || !aligned ? 'is-free' : ''} ${settings.karaokeFill ? 'has-fill' : ''}`}
        style={{ ['--lyric-size' as string]: `${size.size}px`, ['--lyric-lh' as string]: `${size.lineHeight}px` }}
        onWheel={enterFree}
        onPointerDown={(e) => e.target === e.currentTarget && enterFree()}
        onKeyDown={(e) => ['PageUp', 'PageDown', 'Home', 'End'].includes(e.key) && enterFree()}
        data-testid="lyrics-scroll"
      >
        <div className="lyrics-list">
          {lines.map((line, i) => {
            const gap = isGapLine(line);
            const state = !aligned ? 'is-neutral' : i === active ? 'is-active' : i < active ? 'is-past' : 'is-future';
            const dist = aligned ? Math.min(Math.abs(i - Math.max(active, 0)), 6) : 0;
            return (
              <p
                key={`${i}-${line.time}`}
                ref={(el) => {
                  lineEls.current[i] = el;
                }}
                className={`lyric ${state} ${gap ? 'is-gap' : ''}`}
                style={{ ['--dist' as string]: dist }}
                onClick={seekable ? () => player.seekToLyric(line.time) : undefined}
                data-testid="lyric-line"
                data-active={i === active ? 'true' : undefined}
                title={aligned && seekable ? 'Jump here' : undefined}
              >
                {gap ? (
                  <span className="lyric-dots" aria-label="Instrumental">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : settings.karaokeFill && timeline[i] ? (
                  <span className="lyric-text">
                    {timeline[i]!.map((piece) => (
                      <span key={piece.from} className="lyric-word">
                        {line.text.slice(piece.from, piece.to)}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="lyric-text">{line.text}</span>
                )}
              </p>
            );
          })}
        </div>
      </div>
      {free && aligned && (
        <motion.button className="resync-pill" onClick={resync} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} data-testid="resync">
          <AudioLines size={15} /> Back to sync
        </motion.button>
      )}
    </div>
  );
}

/* --------------------------------- Status --------------------------------- */

function LyricsStatus({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="lyrics-status">
      <div className="lyrics-status-icon">{icon}</div>
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

function LyricsBody({ track }: { track: Track }) {
  const { lyrics, lyricsStatus, lyricsError, mode, durationMs } = useStore(player.store, (s) => ({
    lyrics: s.lyrics,
    lyricsStatus: s.lyricsStatus,
    lyricsError: s.lyricsError,
    mode: s.mode,
    durationMs: s.durationMs,
  }));
  const settings = useStore(core.settings);

  if (lyricsStatus === 'loading' || lyricsStatus === 'idle') {
    return (
      <div className="lyrics-skeleton" aria-label="Loading lyrics">
        {[72, 58, 84, 46, 66, 78, 52].map((w, i) => (
          <div key={i} className="skeleton on-media" style={{ width: `${w}%`, animationDelay: `${i * 80}ms` }} />
        ))}
      </div>
    );
  }
  if (lyricsStatus === 'error') {
    return (
      <LyricsStatus
        icon={<WifiOff size={26} />}
        title="Couldn't load lyrics"
        body={lyricsError ?? 'Check your connection and try again.'}
        action={
          <Button variant="secondary" className="on-media" icon={<RefreshCw size={15} />} onClick={() => player.retryLyrics()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (lyrics?.instrumental && !lyrics.synced && !lyrics.plain) {
    return <LyricsStatus icon={<AudioLines size={26} />} title="Instrumental" body="No words here — just enjoy the music." />;
  }
  if (lyrics?.synced) {
    return (
      <>
        {mode === 'preview' && <div className="lyrics-banner">Preview clips aren't aligned with the lyrics, so lines won't highlight.</div>}
        <SyncedLyrics key={track.id} lines={lyrics.synced} durationMs={durationMs} settings={settings} aligned={mode !== 'preview'} seekable={mode !== 'follow'} />
      </>
    );
  }
  if (lyrics?.plain) {
    const size = lyricSizes[settings.lyricSize];
    return (
      <div className="lyrics-scroll is-free is-plain" style={{ ['--lyric-size' as string]: `${Math.round(size.size * 0.8)}px`, ['--lyric-lh' as string]: `${Math.round(size.lineHeight * 0.86)}px` }}>
        <div className="lyrics-plain-note">
          <Captions size={14} /> These lyrics aren't time-synced yet
        </div>
        <div className="lyrics-list">
          {lyrics.plain.split(/\n{2,}/).map((stanza, i) => (
            <p key={i} className="lyric is-neutral stanza">
              {stanza}
            </p>
          ))}
        </div>
      </div>
    );
  }
  return (
    <LyricsStatus
      icon={<MicVocal size={26} />}
      title="No lyrics yet"
      body={`We couldn't find lyrics for “${track.title}”. Community lyrics are added every day.`}
      action={
        <Button variant="secondary" className="on-media" icon={<RefreshCw size={15} />} onClick={() => player.retryLyrics()}>
          Check again
        </Button>
      }
    />
  );
}

/* --------------------------------- Controls ------------------------------- */

function OffsetControl() {
  const offset = useStore(core.settings, (s) => s.lyricOffsetMs);
  const set = (v: number) => core.updateSettings({ lyricOffsetMs: Math.max(-10_000, Math.min(10_000, Math.round(v / 100) * 100)) });
  return (
    <div className="offset-control" title="Lyric timing — positive values show lines later">
      <button aria-label="Show lyrics earlier" onClick={() => set(offset - 250)}>
        <Minus size={14} />
      </button>
      <button className="offset-value" onClick={() => set(0)} title="Reset timing">
        {offset === 0 ? 'In sync' : `${offset > 0 ? '+' : '−'}${(Math.abs(offset) / 1000).toFixed(2).replace(/0$/, '')}s`}
      </button>
      <button aria-label="Show lyrics later" onClick={() => set(offset + 250)}>
        <Plus size={14} />
      </button>
    </div>
  );
}

function MoreLyricsMenu({ track }: { track: Track }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const lyrics = useStore(player.store, (s) => s.lyrics);
  const size = useStore(core.settings, (s) => s.lyricSize);
  const autoScroll = useStore(core.settings, (s) => s.autoScroll);
  const karaoke = useStore(core.settings, (s) => s.karaokeFill);
  const close = () => setOpen(false);
  return (
    <>
      <IconButton ref={ref} tone="onMedia" label="Lyrics options" active={open} onClick={() => setOpen((o) => !o)}>
        <Type size={18} />
      </IconButton>
      <Popover anchor={ref} open={open} onClose={close} width={240} side="top" align="start">
        <MenuLabel>Text size</MenuLabel>
        {(['small', 'medium', 'large'] as const).map((s) => (
          <MenuItem key={s} checked={size === s} onSelect={() => core.updateSettings({ lyricSize: s })}>
            {s[0]!.toUpperCase() + s.slice(1)}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem checked={autoScroll} onSelect={() => core.updateSettings({ autoScroll: !autoScroll })}>
          Follow the singer
        </MenuItem>
        <MenuItem checked={karaoke} onSelect={() => core.updateSettings({ karaokeFill: !karaoke })}>
          Karaoke fill
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<Copy size={15} />} disabled={!lyrics?.plain && !lyrics?.synced} onSelect={() => (close(), void copyLyrics(lyrics, track.title))}>
          Copy lyrics
        </MenuItem>
        <MenuItem icon={<Captions size={15} />} disabled={!lyrics?.synced} onSelect={() => (close(), void copyLyrics(lyrics, track.title, true))}>
          Copy as LRC
        </MenuItem>
        {track.source !== 'local' && track.source !== 'external' && (
          <>
            <MenuSeparator />
            <MenuLabel>Full song</MenuLabel>
            <FullSongMenuItems track={track} close={close} />
          </>
        )}
      </Popover>
    </>
  );
}

/* ----------------------------------- View --------------------------------- */

const KARAOKE_LAYOUT_KEY = 'lyrix.karaoke-layout';

/**
 * Karaoke view while a full song plays: the lyrics get the screen and the
 * YouTube player sits small (its 200 px minimum) in the bottom-right corner.
 * On by default; the choice is remembered on this PC.
 */
function useKaraokeLayout(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(KARAOKE_LAYOUT_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const set = useCallback((next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(KARAOKE_LAYOUT_KEY, next ? 'on' : 'off');
    } catch {
      // not remembered, still switched
    }
  }, []);
  return [on, set];
}

export function LyricsView() {
  const track = useStore(player.store, (s) => s.track);
  const mode = useStore(player.store, (s) => s.mode);
  const lyrics = useStore(player.store, (s) => s.lyrics);
  const app = useStore(player.store, (s) => s.external?.app);
  const canNext = useStore(player.store, (s) => s.mode === 'follow' || (s.index >= 0 && s.index < s.queue.length - 1));
  const [karaokeLayout, setKaraokeLayout] = useKaraokeLayout();
  if (!track) return null;
  const video = mode === 'youtube';
  const karaoke = video && karaokeLayout;
  const follow = mode === 'follow';
  const [a, b] = gradientFor(`${track.album ?? track.title}${track.artist}`);
  const meta = [track.album, track.releaseYear].filter(Boolean).join(' · ');

  return (
    <motion.section
      className={`lyrics-view ${video ? 'has-video' : ''} ${karaoke ? 'is-karaoke' : ''}`}
      data-testid="lyrics-view"
      data-source={sourceAttr(mode)}
      initial={{ opacity: 0, y: 36, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 28, scale: 0.99, transition: { duration: 0.2, ease: [0.3, 0, 1, 1] } }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
    >
      <div className="lv-bg" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${a}, ${b})` }}>
        {track.artworkUrl && <img key={track.artworkUrl} src={track.artworkUrl} alt="" />}
        <div className="lv-scrim" />
      </div>

      <div className="lv-layout">
        <div className="lv-side">
          {video ? (
            // The YouTube player (see VideoHost) is laid over this slot. In the
            // karaoke view the slot comes last instead (bottom-right corner).
            !karaoke && <div className="lv-video" data-video-slot data-testid="video-slot" />
          ) : (
            <motion.div key={track.id} className="lv-art" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 24 }}>
              <Artwork track={track} size="100%" radius="var(--radius-artwork-large)" eager />
            </motion.div>
          )}
          <div className="lv-meta">
            <h1 className="lv-title">{track.title}</h1>
            <p className="lv-artist">{track.artist}</p>
            {meta && !video && <p className="lv-album">{meta}</p>}
            <div className="lv-sources">
              <SourceBadge track={track} />
              {track.source !== 'local' && <OpenInButton track={track} />}
            </div>
          </div>

          <Scrubber tone="onMedia" position={() => player.position()} duration={() => player.duration()} onSeek={(ms) => player.seek(ms)} disabled={follow} />

          <div className="lv-transport">
            <IconButton tone="onMedia" label={follow ? `Previous in ${app ?? 'the other app'}` : 'Previous'} onClick={() => player.prev()}>
              <SkipBack size={20} fill="currentColor" />
            </IconButton>
            <PlayPauseButton size="lg" tone="onMedia" />
            <IconButton tone="onMedia" label={follow ? `Next in ${app ?? 'the other app'}` : 'Next'} disabled={!canNext} onClick={() => player.next()}>
              <SkipForward size={20} fill="currentColor" />
            </IconButton>
          </div>

          <div className="lv-actions">
            <FavoriteButton track={track} tone="onMedia" />
            <AddToPlaylistButton track={track} tone="onMedia" />
            <MoreLyricsMenu track={track} />
            {video && (
              <IconButton
                tone="onMedia"
                label={karaoke ? 'Bigger video' : 'Karaoke view: big lyrics, small video'}
                onClick={() => setKaraokeLayout(!karaoke)}
                data-testid="karaoke-layout"
              >
                {karaoke ? <Maximize2 size={18} /> : <Minimize2 size={18} />}
              </IconButton>
            )}
            <OffsetControl />
          </div>

          <div className="lv-mode">
            {mode === 'clock' && (
              <>
                <p>
                  <strong>Sing-along.</strong> Start the song on any player, press play here, and click a line to line them up.
                </p>
                {track.previewUrl && (
                  <Button size="sm" variant="ghost" className="on-media" icon={<Play size={14} fill="currentColor" />} onClick={() => player.playPreview()}>
                    Hear 30-second preview
                  </Button>
                )}
              </>
            )}
            {mode === 'preview' && (
              <>
                <p>
                  <strong>Preview.</strong> Playing Apple Music's 30-second clip.
                </p>
                <Button size="sm" variant="ghost" className="on-media" icon={<X size={14} />} onClick={() => player.stopPreview()}>
                  Stop preview
                </Button>
              </>
            )}
            {mode === 'local' && (
              <p>
                <FileMusic size={14} /> <strong>Playing from your PC.</strong> Lyrics follow the audio exactly.
              </p>
            )}
            {video && (
              <p>
                <strong>Full song on YouTube.</strong> Lyrics follow the video. Wrong video? Use the YouTube menu above.
              </p>
            )}
            {follow && (
              <p>
                <strong>Following {app ?? 'another app'}.</strong> Lyrics move with the song. Skip or pause here or in {app ?? 'the app'}.
              </p>
            )}
          </div>

          {karaoke && <div className="lv-video is-small" data-video-slot data-testid="video-slot" />}
        </div>

        <div className="lv-lyrics">
          <LyricsBody track={track} />
          {lyrics && lyrics.source !== 'none' && (lyrics.synced || lyrics.plain) && (
            <div className="lv-credit">{lyrics.source === 'embedded' ? 'Lyrics from the file’s tags' : 'Lyrics via LRCLIB'}</div>
          )}
        </div>
      </div>

      <IconButton tone="onMedia" className="lv-close" label="Close lyrics (Esc)" onClick={() => player.setLyricsOpen(false)} data-testid="lyrics-close">
        <X size={20} />
      </IconButton>
    </motion.section>
  );
}
