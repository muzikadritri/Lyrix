import { favoritesList, formatRelative, formatTotalDuration, playlistsList, pluralize } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { Mosaic } from '../components/Artwork';
import { Button, Segmented } from '../components/Controls';
import { Heart, ListMusic, MicVocal, Plus, Search } from '../components/Icons';
import { EmptyState } from '../components/States';
import { playlistEditor } from '../components/TrackActions';
import { TrackRow } from '../components/Tracks';
import { core } from '../lib/core';
import { focusSearch, nav } from '../lib/nav';
import { player } from '../lib/player';

export function LibraryView({ tab = 'favorites' }: { tab?: 'favorites' | 'playlists' }) {
  const favorites = useStore(core.library, favoritesList);
  const playlists = useStore(core.library, playlistsList);
  const queue = favorites.map((f) => f.track);

  return (
    <div className="page library" data-testid="view-library">
      <header className="page-header">
        <div>
          <h1>Library</h1>
          <p className="page-sub">
            {pluralize(favorites.length, 'favorite')} · {pluralize(playlists.length, 'playlist')}
          </p>
        </div>
        <Segmented
          label="Library section"
          value={tab}
          onChange={(t) => nav.replace({ name: 'library', tab: t })}
          options={[
            { value: 'favorites', label: 'Favorites', icon: <Heart size={15} /> },
            { value: 'playlists', label: 'Playlists', icon: <ListMusic size={15} /> },
          ]}
        />
      </header>

      {tab === 'favorites' ? (
        favorites.length === 0 ? (
          <EmptyState
            icon={<Heart size={28} />}
            title="No favorites yet"
            body="Tap the heart on any song to keep its lyrics one click away — on this PC and your iPhone."
            action={
              <Button variant="primary" icon={<Search size={16} />} onClick={() => (nav.push({ name: 'search' }), focusSearch())}>
                Find a song
              </Button>
            }
          />
        ) : (
          <section className="section">
            <div className="list-toolbar">
              <Button variant="primary" icon={<MicVocal size={16} />} onClick={() => player.open(queue[0]!, { queue, showLyrics: true })}>
                Sing through favorites
              </Button>
            </div>
            <div className="track-list">
              {favorites.map((f, i) => (
                <TrackRow key={f.id} track={f.track} index={i} queue={queue} meta={formatRelative(f.addedAt)} />
              ))}
            </div>
          </section>
        )
      ) : (
        <section className="section">
          <div className="playlist-grid">
            <button className="playlist-card is-new" onClick={() => playlistEditor.create()} data-testid="new-playlist">
              <span className="card-art new-icon">
                <Plus size={28} />
              </span>
              <span className="pc-title">New playlist</span>
              <span className="pc-sub">Collect songs to sing</span>
            </button>
            {playlists.map((p) => (
              <button key={p.id} className="playlist-card" onClick={() => nav.push({ name: 'playlist', id: p.id })} data-testid="playlist-card">
                <span className="card-art">
                  <Mosaic tracks={p.tracks} size="100%" />
                </span>
                <span className="pc-title truncate">{p.name}</span>
                <span className="pc-sub">
                  {pluralize(p.tracks.length, 'song')}
                  {p.tracks.length > 0 ? ` · ${formatTotalDuration(p.tracks.reduce((n, t) => n + (t.durationMs ?? 0), 0))}` : ''}
                </span>
              </button>
            ))}
          </div>
          {playlists.length === 0 && <p className="hint-text">Playlists you create here appear on your iPhone too when you're signed in.</p>}
        </section>
      )}
    </div>
  );
}
