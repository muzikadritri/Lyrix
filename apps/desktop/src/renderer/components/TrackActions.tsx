import { createStore, playlistsList, type Playlist, type Track } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useEffect, useRef, useState } from 'react';
import { core, forLibrary } from '../lib/core';
import { nav } from '../lib/nav';
import { player } from '../lib/player';
import { toast } from '../lib/toast';
import { Button, IconButton, TextField } from './Controls';
import { FullSongMenuItems } from './FullSong';
import { Ellipsis, Heart, ListPlus, MicVocal, Plus } from './Icons';
import { Dialog, MenuItem, MenuLabel, MenuSeparator, Popover } from './Overlays';

/* ------------------------- Global playlist editor -------------------------- */

interface EditorState {
  open: boolean;
  mode: 'create' | 'rename';
  playlist?: Playlist;
  addTrack?: Track;
}

const editorStore = createStore<EditorState>({ open: false, mode: 'create' });

export const playlistEditor = {
  create(addTrack?: Track) {
    editorStore.setState({ open: true, mode: 'create', addTrack });
  },
  rename(playlist: Playlist) {
    editorStore.setState({ open: true, mode: 'rename', playlist });
  },
};

export function PlaylistEditorDialog() {
  const state = useStore(editorStore);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!state.open) return;
    setName(state.mode === 'rename' ? (state.playlist?.name ?? '') : '');
    setDescription(state.mode === 'rename' ? (state.playlist?.description ?? '') : '');
  }, [state]);

  const close = () => editorStore.setState((s) => ({ ...s, open: false }));
  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (state.mode === 'rename' && state.playlist) {
      core.renamePlaylist(state.playlist.id, trimmed, description);
      toast('Playlist updated', { tone: 'success' });
    } else {
      const p = core.createPlaylist(trimmed, state.addTrack ? [forLibrary(state.addTrack)] : [], description);
      toast(state.addTrack ? `Added to “${p.name}”` : `Created “${p.name}”`, {
        tone: 'success',
        action: { label: 'View', run: () => nav.push({ name: 'playlist', id: p.id }) },
      });
    }
    close();
  };

  return (
    <Dialog
      open={state.open}
      onClose={close}
      title={state.mode === 'rename' ? 'Edit playlist' : 'New playlist'}
      description={state.addTrack ? `“${state.addTrack.title}” will be added to it.` : 'Playlists sync to your iPhone when you are signed in.'}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!name.trim()}>
            {state.mode === 'rename' ? 'Save' : 'Create'}
          </Button>
        </>
      }
    >
      <form
        className="form-stack"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <TextField label="Name" value={name} maxLength={80} placeholder="Late-night sing-alongs" onChange={(e) => setName(e.target.value)} autoFocus />
        <TextField label="Description" value={description} maxLength={200} placeholder="Optional" onChange={(e) => setDescription(e.target.value)} />
      </form>
    </Dialog>
  );
}

/* ------------------------------ Favorite button ---------------------------- */

export function FavoriteButton({ track, size = 'md', tone }: { track: Track; size?: 'sm' | 'md' | 'lg'; tone?: 'default' | 'onMedia' }) {
  const fav = useStore(core.library, (s) => Boolean(s.favorites[track.id] && !s.favorites[track.id]!.deleted));
  const [pulse, setPulse] = useState(0);
  return (
    <IconButton
      label={fav ? 'Remove from Favorites' : 'Add to Favorites'}
      size={size}
      tone={tone}
      active={fav}
      className={`fav-btn ${fav ? 'is-fav' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        const now = core.toggleFavorite(forLibrary(track));
        setPulse((p) => p + 1);
        toast(now ? 'Added to Favorites' : 'Removed from Favorites', { tone: now ? 'success' : 'default' });
      }}
    >
      <Heart key={pulse} size={size === 'sm' ? 16 : size === 'lg' ? 22 : 18} className={pulse ? 'pop' : ''} fill={fav ? 'currentColor' : 'none'} />
    </IconButton>
  );
}

/* ------------------------------ Add to playlist ---------------------------- */

function addTo(p: Playlist, track: Track) {
  const added = core.addToPlaylist(p.id, forLibrary(track));
  toast(added ? `Added to “${p.name}”` : `Already in “${p.name}”`, {
    tone: added ? 'success' : 'default',
    action: { label: 'View', run: () => nav.push({ name: 'playlist', id: p.id }) },
  });
}

export function PlaylistMenuItems({ track, onDone }: { track: Track; onDone: () => void }) {
  const playlists = useStore(core.library, playlistsList);
  return (
    <>
      <MenuLabel>Add to playlist</MenuLabel>
      <MenuItem
        icon={<Plus size={16} />}
        onSelect={() => {
          onDone();
          playlistEditor.create(track);
        }}
      >
        New playlist…
      </MenuItem>
      {playlists.length > 0 && <MenuSeparator />}
      <div className="menu-scroll">
        {playlists.map((p) => {
          const contains = p.tracks.some((t) => t.id === track.id);
          return (
            <MenuItem
              key={p.id}
              icon={<ListPlus size={16} />}
              checked={contains}
              onSelect={() => {
                onDone();
                addTo(p, track);
              }}
            >
              {p.name}
            </MenuItem>
          );
        })}
      </div>
    </>
  );
}

export function AddToPlaylistButton({ track, tone, size = 'md' }: { track: Track; tone?: 'default' | 'onMedia'; size?: 'sm' | 'md' | 'lg' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <IconButton ref={ref} label="Add to playlist" size={size} tone={tone} active={open} onClick={(e) => (e.stopPropagation(), setOpen((o) => !o))}>
        <ListPlus size={size === 'lg' ? 22 : 18} />
      </IconButton>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={250}>
        <PlaylistMenuItems track={track} onDone={() => setOpen(false)} />
      </Popover>
    </>
  );
}

/** "…" menu on track rows and cards. */
export function TrackMenuButton({ track, queue, extra }: { track: Track; queue?: Track[]; extra?: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const fav = useStore(core.library, (s) => Boolean(s.favorites[track.id] && !s.favorites[track.id]!.deleted));
  const close = () => setOpen(false);
  return (
    <>
      <IconButton ref={ref} label="More options" size="sm" active={open} className="row-more" onClick={(e) => (e.stopPropagation(), setOpen((o) => !o))}>
        <Ellipsis size={18} />
      </IconButton>
      <Popover anchor={ref} open={open} onClose={close} width={250}>
        <MenuItem
          icon={<MicVocal size={16} />}
          onSelect={() => {
            close();
            player.open(track, { queue, showLyrics: true });
          }}
        >
          Show lyrics
        </MenuItem>
        <MenuItem
          icon={<Heart size={16} fill={fav ? 'currentColor' : 'none'} />}
          onSelect={() => {
            close();
            const now = core.toggleFavorite(forLibrary(track));
            toast(now ? 'Added to Favorites' : 'Removed from Favorites', { tone: now ? 'success' : 'default' });
          }}
        >
          {fav ? 'Remove from Favorites' : 'Add to Favorites'}
        </MenuItem>
        {extra?.(close)}
        <MenuSeparator />
        <FullSongMenuItems track={track} close={close} compact />
        <MenuSeparator />
        <PlaylistMenuItems track={track} onDone={close} />
      </Popover>
    </>
  );
}
