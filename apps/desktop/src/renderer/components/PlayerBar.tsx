import { useStore } from '@lyrix/shared/react';
import { AnimatePresence, motion } from 'motion/react';
import { player, sourceAttr, type PlayMode } from '../lib/player';
import { Artwork } from './Artwork';
import { IconButton, Spinner } from './Controls';
import { AudioLines, FileMusic, MicVocal, Pause, Play, Radio, SkipBack, SkipForward, X, YouTubeMark } from './Icons';
import { NowPlayingBar, NowPlayingChip, useLyrixIdle, useNowPlaying } from './NowPlaying';
import { Scrubber } from './Scrubber';
import { AddToPlaylistButton, FavoriteButton } from './TrackActions';

const MODE_LABEL: Record<Exclude<PlayMode, 'follow'>, string> = {
  clock: 'Sing-along',
  preview: 'Preview',
  local: 'From your PC',
  youtube: 'YouTube',
};

const MODE_TITLE: Partial<Record<PlayMode, string>> = {
  clock: 'Lyrics run on a timer — start the song on any player and press play',
  youtube: 'Full song in YouTube’s player',
};

function ModeChip() {
  const mode = useStore(player.store, (s) => s.mode);
  const app = useStore(player.store, (s) => s.external?.app);
  const searching = useStore(player.store, (s) => s.videoStatus === 'searching');
  const icon =
    mode === 'local' ? <FileMusic size={13} /> : mode === 'youtube' ? <YouTubeMark size={14} /> : mode === 'follow' ? <Radio size={13} /> : searching ? <Spinner size={12} /> : <AudioLines size={13} />;
  const label = mode === 'follow' ? `In ${app ?? 'another app'}` : mode === 'clock' && searching ? 'Finding full song…' : MODE_LABEL[mode];
  return (
    <span className={`mode-chip mode-${mode}`} title={MODE_TITLE[mode]} data-testid="mode-chip">
      {icon}
      {label}
    </span>
  );
}

export function PlayPauseButton({ size = 'md', tone }: { size?: 'md' | 'lg'; tone?: 'default' | 'onMedia' }) {
  const { playing, buffering, track } = useStore(player.store, (s) => ({ playing: s.playing, buffering: s.buffering, track: s.track }), );
  return (
    <button
      data-testid="play-toggle"
      className={`play-btn play-btn-${size} ${tone === 'onMedia' ? 'on-media' : ''}`}
      aria-label={playing ? 'Pause (Space)' : 'Play (Space)'}
      title={playing ? 'Pause (Space)' : 'Play (Space)'}
      disabled={!track}
      onClick={() => player.toggle()}
    >
      {buffering && playing ? <Spinner size={size === 'lg' ? 22 : 16} /> : playing ? <Pause size={size === 'lg' ? 24 : 18} fill="currentColor" /> : <Play size={size === 'lg' ? 24 : 18} fill="currentColor" className="play-glyph" />}
    </button>
  );
}

/** True when the player bar (Lyrix's own, or the "now playing" one) is shown. */
export function usePlayerBarVisible(): boolean {
  const own = useStore(player.store, (s) => s.track !== null);
  const np = useNowPlaying();
  return own || np !== null;
}

export function PlayerBar() {
  const track = useStore(player.store, (s) => s.track);
  const mode = useStore(player.store, (s) => s.mode);
  const lyricsOpen = useStore(player.store, (s) => s.lyricsOpen);
  const canNext = useStore(player.store, (s) => s.mode === 'follow' || (s.index >= 0 && s.index < s.queue.length - 1));
  const np = useNowPlaying();
  const idle = useLyrixIdle();
  const otherApp = np && mode !== 'follow' && idle && np.playing ? np : null;

  return (
    <AnimatePresence mode="wait">
      {!track && np && (
        <motion.footer
          key="now-playing"
          className="player-bar is-now-playing"
          data-testid="player-bar"
          data-source="external-idle"
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0, transition: { duration: 0.16 } }}
          transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        >
          <NowPlayingBar np={np} />
        </motion.footer>
      )}
      {track && !lyricsOpen && (
        <motion.footer
          key="player"
          className="player-bar"
          data-testid="player-bar"
          data-source={sourceAttr(mode)}
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0, transition: { duration: 0.16 } }}
          transition={{ type: 'spring', stiffness: 380, damping: 34 }}
        >
          <div className="pb-now" role="button" tabIndex={0} onClick={() => player.setLyricsOpen(true)} onKeyDown={(e) => e.key === 'Enter' && player.setLyricsOpen(true)} title="Show lyrics (Ctrl+L)">
            <Artwork track={track} size={52} radius="10px" eager />
            <div className="pb-text">
              <span className="pb-title truncate">{track.title}</span>
              <span className="pb-artist truncate">{track.artist}</span>
            </div>
          </div>
          <div className="pb-heart">
            <FavoriteButton track={track} size="sm" />
          </div>

          <div className="pb-center">
            <div className="pb-transport">
              <IconButton label="Previous" size="sm" onClick={() => player.prev()}>
                <SkipBack size={17} fill="currentColor" />
              </IconButton>
              <PlayPauseButton />
              <IconButton label="Next" size="sm" disabled={!canNext} onClick={() => player.next()}>
                <SkipForward size={17} fill="currentColor" />
              </IconButton>
            </div>
            <Scrubber
              position={() => player.position()}
              duration={() => player.duration()}
              onSeek={(ms) => player.seek(ms)}
              disabled={mode === 'follow'}
              testId="player-scrubber"
            />
          </div>

          <div className="pb-right">
            {otherApp ? <NowPlayingChip np={otherApp} /> : <ModeChip />}
            <AddToPlaylistButton track={track} size="sm" />
            <IconButton label="Show lyrics (Ctrl+L)" size="sm" onClick={() => player.setLyricsOpen(true)} data-testid="open-lyrics">
              <MicVocal size={18} />
            </IconButton>
            <IconButton label="Close player" size="sm" onClick={() => player.close()}>
              <X size={17} />
            </IconButton>
          </div>
        </motion.footer>
      )}
    </AnimatePresence>
  );
}
