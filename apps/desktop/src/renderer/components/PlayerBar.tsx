import { useStore } from '@lyrix/shared/react';
import { AnimatePresence, motion } from 'motion/react';
import { player } from '../lib/player';
import { Artwork } from './Artwork';
import { IconButton, Spinner } from './Controls';
import { AudioLines, FileMusic, MicVocal, Pause, Play, SkipBack, SkipForward, X } from './Icons';
import { Scrubber } from './Scrubber';
import { AddToPlaylistButton, FavoriteButton } from './TrackActions';

const MODE_LABEL = { clock: 'Sing-along', preview: 'Preview', local: 'From your PC' } as const;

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

export function PlayerBar() {
  const track = useStore(player.store, (s) => s.track);
  const mode = useStore(player.store, (s) => s.mode);
  const lyricsOpen = useStore(player.store, (s) => s.lyricsOpen);
  const index = useStore(player.store, (s) => s.index);
  const queueLength = useStore(player.store, (s) => s.queue.length);

  return (
    <AnimatePresence>
      {track && !lyricsOpen && (
        <motion.footer
          className="player-bar"
          data-testid="player-bar"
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
              <IconButton label="Next" size="sm" disabled={index < 0 || index >= queueLength - 1} onClick={() => player.next()}>
                <SkipForward size={17} fill="currentColor" />
              </IconButton>
            </div>
            <Scrubber position={() => player.position()} duration={() => player.duration()} onSeek={(ms) => player.seek(ms)} testId="player-scrubber" />
          </div>

          <div className="pb-right">
            <span className={`mode-chip mode-${mode}`} title={mode === 'clock' ? 'Lyrics run on a timer — start the song on any player and press play' : undefined}>
              {mode === 'local' ? <FileMusic size={13} /> : <AudioLines size={13} />}
              {MODE_LABEL[mode]}
            </span>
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
