import { formatRelative, formatTotalDuration, getPlaylist, pluralize } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useRef, useState } from 'react';
import { Mosaic } from '../components/Artwork';
import { Button } from '../components/Controls';
import { GripVertical, ListMusic, MicVocal, Pencil, Search, Trash } from '../components/Icons';
import { ConfirmDialog, MenuItem } from '../components/Overlays';
import { EmptyState } from '../components/States';
import { playlistEditor } from '../components/TrackActions';
import { TrackRow } from '../components/Tracks';
import { core } from '../lib/core';
import { focusSearch, nav } from '../lib/nav';
import { player } from '../lib/player';
import { toast } from '../lib/toast';

export function PlaylistView({ id }: { id: string }) {
  const playlist = useStore(core.library, (s) => getPlaylist(s, id));
  const [confirm, setConfirm] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  // Pointer-driven reordering (works with Tauri's OS file-drop handler,
  // which swallows HTML5 drag events on Windows).
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number; startY: number; mids: number[]; height: number } | null>(null);

  if (!playlist) {
    return (
      <div className="page">
        <EmptyState
          icon={<ListMusic size={28} />}
          title="This playlist is gone"
          body="It may have been deleted on another device."
          action={<Button onClick={() => nav.replace({ name: 'library', tab: 'playlists' })}>Back to playlists</Button>}
        />
      </div>
    );
  }

  const tracks = playlist.tracks;
  const total = tracks.reduce((n, t) => n + (t.durationMs ?? 0), 0);

  const startDrag = (e: React.PointerEvent<HTMLElement>, from: number) => {
    if (e.button !== 0 || !listRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rows = Array.from(listRef.current.children) as HTMLElement[];
    const rects = rows.map((r) => r.getBoundingClientRect());
    setDrag({ from, to: from, dy: 0, startY: e.clientY, mids: rects.map((r) => r.top + r.height / 2), height: rects[from]?.height ?? 60 });
  };
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    const center = drag.mids[drag.from]! + dy;
    let to = drag.from;
    while (to < drag.mids.length - 1 && center > drag.mids[to + 1]!) to++;
    while (to > 0 && center < drag.mids[to - 1]!) to--;
    setDrag({ ...drag, dy, to });
  };
  const endDrag = () => {
    if (drag && drag.to !== drag.from) core.movePlaylistTrack(playlist.id, drag.from, drag.to);
    setDrag(null);
  };
  const offsetFor = (i: number) => {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -drag.height;
    if (drag.from > drag.to && i < drag.from && i >= drag.to) return drag.height;
    return 0;
  };

  return (
    <div className="page playlist" data-testid="view-playlist">
      <header className="playlist-hero">
        <Mosaic tracks={tracks} size={188} />
        <div className="ph-text">
          <span className="eyebrow">Playlist</span>
          <h1 className="ph-title">{playlist.name}</h1>
          {playlist.description && <p className="ph-desc">{playlist.description}</p>}
          <p className="ph-meta">
            {pluralize(tracks.length, 'song')}
            {total > 0 ? ` · ${formatTotalDuration(total)}` : ''} · Updated {formatRelative(playlist.updatedAt)}
          </p>
          <div className="ph-actions">
            <Button variant="primary" icon={<MicVocal size={16} />} disabled={!tracks.length} onClick={() => player.open(tracks[0]!, { queue: tracks, showLyrics: true })}>
              Sing along
            </Button>
            <Button variant="secondary" icon={<Pencil size={15} />} onClick={() => playlistEditor.rename(playlist)}>
              Edit
            </Button>
            <Button variant="ghost" icon={<Trash size={15} />} onClick={() => setConfirm(true)}>
              Delete
            </Button>
          </div>
        </div>
      </header>

      {tracks.length === 0 ? (
        <EmptyState
          icon={<ListMusic size={28} />}
          title="Nothing here yet"
          body="Use “Add to playlist” on any song to start filling it."
          action={
            <Button variant="primary" icon={<Search size={16} />} onClick={() => (nav.push({ name: 'search' }), focusSearch())}>
              Find songs
            </Button>
          }
        />
      ) : (
        <section className="section">
          <div className="track-list is-reorderable" ref={listRef}>
            {tracks.map((t, i) => (
              <div
                key={t.id}
                className={`drag-row ${drag?.from === i ? 'is-dragging' : ''}`}
                style={drag ? { transform: `translateY(${offsetFor(i)}px)` } : undefined}
              >
                <TrackRow
                  track={t}
                  index={i}
                  queue={tracks}
                  leading={
                    <span
                      className="grip"
                      title="Drag to reorder"
                      aria-label={`Reorder ${t.title}`}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => startDrag(e, i)}
                      onPointerMove={moveDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={() => setDrag(null)}
                      onKeyDown={(e) => {
                        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                          e.preventDefault();
                          e.stopPropagation();
                          const to = e.key === 'ArrowUp' ? i - 1 : i + 1;
                          if (to >= 0 && to < tracks.length) core.movePlaylistTrack(playlist.id, i, to);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                    >
                      <GripVertical size={16} />
                    </span>
                  }
                  menuExtra={(close) => (
                    <MenuItem
                      icon={<Trash size={15} />}
                      danger
                      onSelect={() => {
                        close();
                        core.removeFromPlaylist(playlist.id, t.id);
                        toast(`Removed from “${playlist.name}”`, {
                          action: { label: 'Undo', run: () => core.addToPlaylist(playlist.id, t) },
                        });
                      }}
                    >
                      Remove from this playlist
                    </MenuItem>
                  )}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Delete “${playlist.name}”?`}
        description="It will be removed from all your devices. The songs stay in your favorites."
        confirmLabel="Delete playlist"
        danger
        onConfirm={() => {
          core.deletePlaylist(playlist.id);
          nav.replace({ name: 'library', tab: 'playlists' });
          toast('Playlist deleted');
        }}
      />
    </div>
  );
}
