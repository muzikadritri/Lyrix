import { nowPlayingKey, nowPlayingPosition, sameNowPlaying, trackFromNowPlaying, type NowPlaying, type Track } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { core } from '../lib/core';
import { useFrame } from '../lib/hooks';
import { controlNowPlaying, nowPlayingStore } from '../lib/nowplaying';
import { player } from '../lib/player';
import { Artwork } from './Artwork';
import { IconButton } from './Controls';
import { MicVocal, Pause, Play, Radio, SkipBack, SkipForward } from './Icons';

/** What another app is playing, while "Follow other apps" is on. */
export function useNowPlaying(): NowPlaying | null {
  const follow = useStore(core.settings, (s) => s.followNowPlaying);
  const np = useStore(nowPlayingStore);
  return follow ? np : null;
}

/** True while Lyrix itself isn't playing anything (so following makes sense). */
export function useLyrixIdle(): boolean {
  return useStore(player.store, (s) => !s.track || (s.mode !== 'follow' && !s.playing));
}

/** The catalog track for a now-playing sample (better artwork), else the sample itself. */
export function useResolvedNowPlaying(np: NowPlaying | null): Track | null {
  const key = np ? nowPlayingKey(np) : '';
  const fallback = useMemo(() => (np ? trackFromNowPlaying(np) : null), [key, np?.artworkUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  const [resolved, setResolved] = useState<{ key: string; track: Track } | null>(null);
  useEffect(() => {
    if (!np) return;
    const controller = new AbortController();
    core
      .resolveNowPlaying(np, controller.signal)
      .then((track) => !controller.signal.aborted && setResolved({ key, track }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fallback) return null;
  const t = resolved?.key === key ? resolved.track : fallback;
  return { ...t, artworkUrl: t.artworkUrl ?? fallback.artworkUrl };
}

/** Shows lyrics for the other app's song, following its clock. */
export function openNowPlaying(np: NowPlaying) {
  const s = player.state;
  if (s.mode === 'follow' && sameNowPlaying(s.external, np)) player.setLyricsOpen(true);
  else player.follow(np, { showLyrics: true });
}

function NowPlayingProgress({ np }: { np: NowPlaying }) {
  const fill = useRef<HTMLDivElement>(null);
  useFrame(() => {
    const d = np.durationMs ?? 0;
    if (fill.current) fill.current.style.transform = `scaleX(${d > 0 ? Math.min(1, nowPlayingPosition(np) / d) : 0})`;
  });
  return (
    <div className="np-progress" aria-hidden="true">
      <div ref={fill} className="np-progress-fill" />
    </div>
  );
}

/** Home: "Now playing in Spotify" with a live progress line. */
export function NowPlayingCard() {
  const np = useNowPlaying();
  const following = useStore(player.store, (s) => s.mode === 'follow');
  const track = useResolvedNowPlaying(np);
  if (!np || !track) return null;
  return (
    <motion.button
      className="continue-card np-card"
      onClick={() => openNowPlaying(np)}
      data-testid="now-playing-card"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="continue-bg" aria-hidden="true">
        {track.artworkUrl && <img src={track.artworkUrl} alt="" />}
      </div>
      <Artwork track={track} size={96} radius="14px" eager />
      <div className="continue-text">
        <span className="eyebrow np-eyebrow">
          <span className={`np-dot ${np.playing ? 'is-live' : ''}`} />
          {following ? `Following ${np.app}` : `Now playing in ${np.app}`}
        </span>
        <span className="continue-title truncate">{track.title}</span>
        <span className="continue-sub truncate">{track.artist}</span>
        <NowPlayingProgress np={np} />
      </div>
      <span className="continue-cta">
        <MicVocal size={16} /> Lyrics
      </span>
    </motion.button>
  );
}

/** Small button that switches Lyrix to following the other app. */
export function NowPlayingChip({ np }: { np: NowPlaying }) {
  return (
    <button className="np-chip" onClick={() => openNowPlaying(np)} data-testid="now-playing-chip" title={`Show lyrics for “${np.title}” playing in ${np.app}`}>
      <span className={`np-dot ${np.playing ? 'is-live' : ''}`} />
      <span className="truncate">
        {np.app}: {np.title}
      </span>
    </button>
  );
}

/** The player bar while Lyrix is idle and another app plays music. */
export function NowPlayingBar({ np }: { np: NowPlaying }) {
  const track = useResolvedNowPlaying(np);
  if (!track) return null;
  return (
    <>
      <div className="pb-now" role="button" tabIndex={0} onClick={() => openNowPlaying(np)} onKeyDown={(e) => e.key === 'Enter' && openNowPlaying(np)} title="Show lyrics">
        <Artwork track={track} size={52} radius="10px" eager />
        <div className="pb-text">
          <span className="pb-title truncate">{track.title}</span>
          <span className="pb-artist truncate">{track.artist}</span>
        </div>
      </div>
      <div className="pb-center">
        <div className="pb-transport">
          <IconButton label={`Previous in ${np.app}`} size="sm" onClick={() => void controlNowPlaying('previous')}>
            <SkipBack size={17} fill="currentColor" />
          </IconButton>
          <button className="play-btn play-btn-md" aria-label={np.playing ? `Pause ${np.app}` : `Play ${np.app}`} title={np.playing ? `Pause ${np.app}` : `Play ${np.app}`} onClick={() => void controlNowPlaying('play_pause')}>
            {np.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="play-glyph" />}
          </button>
          <IconButton label={`Next in ${np.app}`} size="sm" onClick={() => void controlNowPlaying('next')}>
            <SkipForward size={17} fill="currentColor" />
          </IconButton>
        </div>
        <NowPlayingProgress np={np} />
      </div>
      <div className="pb-right">
        <span className="mode-chip mode-follow">
          <Radio size={13} /> Playing in {np.app}
        </span>
        <button className="np-chip is-primary" onClick={() => openNowPlaying(np)} data-testid="now-playing-chip">
          <MicVocal size={14} /> Show lyrics
        </button>
      </div>
    </>
  );
}
