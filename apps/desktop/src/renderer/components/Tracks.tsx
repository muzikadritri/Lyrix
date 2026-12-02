import { formatTime, type Track } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import type { ReactNode } from 'react';
import { player } from '../lib/player';
import { Artwork } from './Artwork';
import { AudioLines, Play } from './Icons';
import { FavoriteButton, TrackMenuButton } from './TrackActions';

function useIsCurrent(id: string) {
  return useStore(player.store, (s) => (s.track?.id === id ? (s.playing ? 'playing' : 'current') : null));
}

export function ExplicitBadge() {
  return (
    <span className="explicit" title="Explicit" aria-label="Explicit">
      E
    </span>
  );
}

export function TrackRow({
  track,
  index,
  queue,
  selected,
  meta,
  menuExtra,
  leading,
  onSelect,
}: {
  track: Track;
  index?: number;
  queue?: Track[];
  selected?: boolean;
  meta?: ReactNode;
  menuExtra?: (close: () => void) => ReactNode;
  leading?: ReactNode;
  onSelect?: () => void;
}) {
  const current = useIsCurrent(track.id);
  const open = () => {
    onSelect?.();
    player.open(track, { queue, showLyrics: true });
  };
  return (
    <div
      className={`track-row ${selected ? 'is-selected' : ''} ${current ? 'is-current' : ''}`}
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => e.key === 'Enter' && open()}
      data-track-id={track.id}
      data-testid="track-row"
    >
      {leading}
      {index !== undefined && (
        <span className="row-index">
          {current === 'playing' ? <AudioLines size={16} className="eq" /> : <span className="row-num">{index + 1}</span>}
          <Play size={14} className="row-play" fill="currentColor" />
        </span>
      )}
      <Artwork track={track} size={44} radius="8px" />
      <div className="row-main">
        <span className="row-title">
          <span className="truncate">{track.title}</span>
          {track.explicit && <ExplicitBadge />}
        </span>
        <span className="row-sub truncate">
          {track.artist}
          {track.album ? ` · ${track.album}` : ''}
        </span>
      </div>
      {meta && <span className="row-meta">{meta}</span>}
      <span className="row-duration">{track.durationMs ? formatTime(track.durationMs) : ''}</span>
      <span className="row-actions" onClick={(e) => e.stopPropagation()}>
        <FavoriteButton track={track} size="sm" />
        <TrackMenuButton track={track} queue={queue} extra={menuExtra} />
      </span>
    </div>
  );
}

export function TrackCard({ track, queue, rank }: { track: Track; queue?: Track[]; rank?: number }) {
  const current = useIsCurrent(track.id);
  const open = () => player.open(track, { queue, showLyrics: true });
  return (
    <div data-testid="track-card" data-track-id={track.id} className={`track-card ${current ? 'is-current' : ''}`} role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && open()}>
      <div className="card-art">
        <Artwork track={track} size="100%" />
        <span className="card-play" aria-hidden="true">
          <Play size={18} fill="currentColor" />
        </span>
        {rank !== undefined && <span className="card-rank">{rank}</span>}
      </div>
      <div className="card-text">
        <span className="card-title">
          <span className="truncate">{track.title}</span>
          {track.explicit && <ExplicitBadge />}
        </span>
        <span className="card-sub truncate">{track.artist}</span>
      </div>
    </div>
  );
}

export function Shelf({ children }: { children: ReactNode }) {
  return <div className="shelf">{children}</div>;
}
