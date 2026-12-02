import { formatTime, pluralize, type Track } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useEffect, useRef, useState } from 'react';
import { Artwork } from '../components/Artwork';
import { Button } from '../components/Controls';
import { Clock, MicVocal, Search, X } from '../components/Icons';
import { EmptyState, ErrorState, SectionHeader, SkeletonRows } from '../components/States';
import { ExplicitBadge, TrackRow } from '../components/Tracks';
import { FavoriteButton } from '../components/TrackActions';
import { core } from '../lib/core';
import { useAsync, useDebounced } from '../lib/hooks';
import { clearRecentSearches, focusSearch, recentSearches, rememberSearch, searchStore } from '../lib/nav';
import { player } from '../lib/player';

const SUGGESTIONS = ['love', 'summer', 'midnight', 'dance', 'home', 'stars'];

function TopResult({ track, queue }: { track: Track; queue: Track[] }) {
  return (
    <div className="top-result" role="button" tabIndex={0} onClick={() => player.open(track, { queue, showLyrics: true })} onKeyDown={(e) => e.key === 'Enter' && player.open(track, { queue, showLyrics: true })} data-testid="top-result">
      <Artwork track={track} size={112} radius="14px" eager />
      <div className="top-text">
        <span className="top-title">
          <span className="truncate">{track.title}</span>
          {track.explicit && <ExplicitBadge />}
        </span>
        <span className="top-sub truncate">
          {track.artist}
          {track.album ? ` · ${track.album}` : ''}
        </span>
        <div className="top-meta">
          {track.genre && <span className="pill">{track.genre}</span>}
          {track.releaseYear && <span className="pill">{track.releaseYear}</span>}
          {track.durationMs && <span className="pill">{formatTime(track.durationMs)}</span>}
        </div>
      </div>
      <div className="top-actions" onClick={(e) => e.stopPropagation()}>
        <FavoriteButton track={track} />
        <Button variant="primary" icon={<MicVocal size={16} />} onClick={() => player.open(track, { queue, showLyrics: true })}>
          Lyrics
        </Button>
      </div>
    </div>
  );
}

export function SearchView() {
  const query = useStore(searchStore, (s) => s.query);
  const debounced = useDebounced(query.trim(), 280);
  const country = useStore(core.settings, (s) => s.country);
  const [selected, setSelected] = useState(0);
  const [recents, setRecents] = useState(recentSearches);
  const listRef = useRef<HTMLDivElement>(null);

  const results = useAsync(async (signal) => (debounced ? core.music.search(debounced, { limit: 40, signal }) : []), [debounced, country]);
  const tracks = results.data ?? [];

  useEffect(() => setSelected(0), [debounced]);
  useEffect(() => {
    if (results.status === 'success' && debounced && results.data.length > 0) {
      rememberSearch(debounced);
    }
  }, [results.status, debounced, results.data]);

  // Arrow keys / Enter from the title-bar search field.
  useEffect(() => {
    const onKey = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (!tracks.length) return;
      if (key === 'ArrowDown') setSelected((i) => Math.min(tracks.length - 1, i + 1));
      else if (key === 'ArrowUp') setSelected((i) => Math.max(0, i - 1));
      else if (key === 'Enter') {
        const t = tracks[selected];
        if (t) player.open(t, { queue: tracks, showLyrics: true });
      }
    };
    window.addEventListener('lyrix:search-key', onKey);
    return () => window.removeEventListener('lyrix:search-key', onKey);
  }, [tracks, selected]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const setQuery = (q: string) => {
    searchStore.setState((s) => ({ ...s, query: q }));
    focusSearch();
  };

  if (!debounced) {
    return (
      <div className="page search" data-testid="view-search">
        <header className="page-header">
          <div>
            <h1>Search</h1>
            <p className="page-sub">Find a song by its title, artist — or a line you remember.</p>
          </div>
        </header>
        {recents.length > 0 && (
          <section className="section">
            <SectionHeader
              title="Recent searches"
              action={
                <Button size="sm" variant="ghost" icon={<X size={14} />} onClick={() => (clearRecentSearches(), setRecents([]))}>
                  Clear
                </Button>
              }
            />
            <div className="chips">
              {recents.map((r) => (
                <button key={r} className="chip" onClick={() => setQuery(r)}>
                  <Clock size={14} /> {r}
                </button>
              ))}
            </div>
          </section>
        )}
        <section className="section">
          <SectionHeader title="Try searching for" />
          <div className="chips">
            {SUGGESTIONS.map((s) => (
              <button key={s} className="chip" onClick={() => setQuery(s)}>
                <Search size={14} /> {s}
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page search" data-testid="view-search">
      <header className="page-header">
        <div>
          <h1 className="truncate">Results for “{debounced}”</h1>
          {results.status === 'success' && <p className="page-sub">{tracks.length === 0 ? 'No songs found' : pluralize(tracks.length, 'song')}</p>}
        </div>
      </header>
      {results.status === 'error' && !tracks.length ? (
        <ErrorState message={results.error} onRetry={results.reload} />
      ) : results.status === 'loading' && !results.data ? (
        <SkeletonRows count={8} />
      ) : tracks.length === 0 ? (
        <EmptyState icon={<Search size={28} />} title={`Nothing for “${debounced}”`} body="Check the spelling, try the artist's name, or search a different line." />
      ) : (
        <div className={`search-results ${results.status === 'loading' ? 'is-refreshing' : ''}`}>
          <section className="section">
            <SectionHeader title="Top result" />
            <TopResult track={tracks[0]!} queue={tracks} />
          </section>
          <section className="section">
            <SectionHeader title="Songs" />
            <div className="track-list" ref={listRef}>
              {tracks.map((t, i) => (
                <div key={t.id} data-index={i} onMouseEnter={() => setSelected(i)}>
                  <TrackRow track={t} index={i} queue={tracks} selected={i === selected} />
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
