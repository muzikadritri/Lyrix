import { gradientFor, type Track } from '@lyrix/shared';
import { useState } from 'react';
import { EighthNote } from './Icons';

/** Album art with a deterministic gradient placeholder while loading / missing. */
export function Artwork({
  track,
  size,
  radius = 'var(--radius-artwork)',
  className = '',
  eager,
}: {
  track: Pick<Track, 'artworkUrl' | 'album' | 'artist' | 'title'> | null;
  size?: number | string;
  radius?: string;
  className?: string;
  eager?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const seed = track ? `${track.album ?? track.title}${track.artist}` : 'lyrix';
  const [a, b] = gradientFor(seed);
  const dim = typeof size === 'number' ? `${size}px` : size;
  return (
    <div
      className={`artwork ${className}`}
      style={{ width: dim, height: dim, borderRadius: radius, background: `linear-gradient(135deg, ${a}, ${b})` }}
    >
      {track?.artworkUrl && !failed ? (
        <img
          src={track.artworkUrl}
          alt=""
          draggable={false}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className={loaded ? 'is-loaded' : ''}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : (
        <EighthNote className="artwork-fallback" aria-hidden="true" />
      )}
    </div>
  );
}

/** 2×2 mosaic of the first four distinct artworks of a playlist. */
export function Mosaic({ tracks, size }: { tracks: Track[]; size: number | string }) {
  const withArt = tracks.filter((t) => t.artworkUrl).slice(0, 4);
  const dim = typeof size === 'number' ? `${size}px` : size;
  if (withArt.length < 4) return <Artwork track={withArt[0] ?? tracks[0] ?? null} size={size} />;
  return (
    <div className="mosaic" style={{ width: dim, height: dim }}>
      {withArt.map((t) => (
        <img key={t.id} src={t.artworkUrl} alt="" draggable={false} loading="lazy" />
      ))}
    </div>
  );
}
