import { createStore, musicServices, MUSIC_SERVICES, parseYouTubeId, serviceUrl, youtubeWatchUrl, type MusicService, type Track } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { useEffect, useRef, useState } from 'react';
import { bridge } from '../lib/bridge';
import { core, describeError } from '../lib/core';
import { nav } from '../lib/nav';
import { player } from '../lib/player';
import { toast } from '../lib/toast';
import { Button, Spinner, TextField } from './Controls';
import { ArrowUpRight, ChevronDown, CircleStop, KeyRound, Link, Play, Radio, RefreshCw, YouTubeMark } from './Icons';
import { Dialog, MenuItem, MenuLabel, MenuSeparator, Popover } from './Overlays';

/* ------------------------------ Open in … -------------------------------- */

/** Opens the track in Spotify / YouTube Music / YouTube / Apple Music. */
export function openInService(track: Track, service: MusicService = core.settings.getState().openIn) {
  const youtubeId = core.youtubeMatchFor(track.id)?.videoId ?? null;
  bridge.app.openExternal(serviceUrl(service, track, { youtubeId }));
}

/** "Open in Spotify" with the other services in a dropdown. */
export function OpenInButton({ track, tone = 'onMedia' }: { track: Track; tone?: 'default' | 'onMedia' }) {
  const openIn = useStore(core.settings, (s) => s.openIn);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <div className={`split-btn ${tone === 'onMedia' ? 'on-media' : ''}`} data-testid="open-in">
      <button className="split-main" onClick={() => openInService(track, openIn)} title={`Open “${track.title}” in ${musicServices[openIn].name}`}>
        <ArrowUpRight size={14} />
        <span>{musicServices[openIn].name}</span>
      </button>
      <button ref={ref} className="split-more" aria-label="Open in another app" title="Open in another app" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="open-in-menu">
        <ChevronDown size={14} />
      </button>
      <Popover anchor={ref} open={open} onClose={close} width={230} align="end">
        <MenuLabel>Open in</MenuLabel>
        {MUSIC_SERVICES.map((s) => (
          <MenuItem key={s} icon={<ServiceDot service={s} />} checked={s === openIn} onSelect={() => (close(), openInService(track, s))}>
            {musicServices[s].name}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem icon={<RefreshCw size={15} />} onSelect={() => (close(), nav.push({ name: 'settings' }), player.setLyricsOpen(false))}>
          Change default…
        </MenuItem>
      </Popover>
    </div>
  );
}

function ServiceDot({ service }: { service: MusicService }) {
  return <span className="service-dot" style={{ background: musicServices[service].color }} />;
}

/* --------------------------- YouTube link dialog -------------------------- */

const linkDialog = createStore<{ track: Track | null }>({ track: null });

export function askForYouTubeLink(track: Track) {
  linkDialog.setState({ track });
}

export function YouTubeLinkDialog() {
  const { track } = useStore(linkDialog);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!track) return;
    const current = core.youtubeMatchFor(track.id);
    setValue(current?.manual && current.videoId ? youtubeWatchUrl(current.videoId) : '');
    setError(null);
  }, [track]);
  const close = () => linkDialog.setState({ track: null });
  const submit = () => {
    if (!track) return;
    if (!parseYouTubeId(value)) {
      setError('Paste a YouTube link, like youtube.com/watch?v=… or youtu.be/…');
      return;
    }
    try {
      player.useYouTubeLink(track, value);
      close();
      toast('Playing your YouTube link', { tone: 'success' });
    } catch (err) {
      setError(describeError(err));
    }
  };
  return (
    <Dialog
      open={track !== null}
      onClose={close}
      title="Use a YouTube link"
      description={track ? `Paste the YouTube video for “${track.title}”. Lyrix remembers it for next time.` : undefined}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={!value.trim()} data-testid="youtube-link-submit">
            Play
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
        <TextField
          label="YouTube link"
          value={value}
          placeholder="https://www.youtube.com/watch?v=…"
          onChange={(e) => (setValue(e.target.value), setError(null))}
          error={error}
          hint="Works without an API key. Music videos, lyric videos and “Topic” uploads all work."
          spellCheck={false}
          autoFocus
          data-testid="youtube-link-input"
        />
      </form>
    </Dialog>
  );
}

/* ----------------------------- Menu items --------------------------------- */

/** YouTube actions for a track (lyrics view menu and track context menus). */
export function FullSongMenuItems({ track, close, compact }: { track: Track; close: () => void; compact?: boolean }) {
  const current = useStore(player.store, (s) => s.track?.id === track.id && s.mode !== 'follow');
  const mode = useStore(player.store, (s) => s.mode);
  const status = useStore(player.store, (s) => s.videoStatus);
  const hasKey = useStore(core.settings, (s) => s.youtubeApiKey.trim().length > 0) || core.builtInYouTubeKey.length > 0;
  const openIn = useStore(core.settings, (s) => s.openIn);
  const [more, setMore] = useState(false);
  if (track.source === 'local' || track.source === 'external') {
    return compact ? null : (
      <MenuItem icon={<ArrowUpRight size={15} />} onSelect={() => (close(), openInService(track, openIn))}>
        Open in {musicServices[openIn].name}
      </MenuItem>
    );
  }
  const playing = current && mode === 'youtube';
  return (
    <>
      {current && !playing && status !== 'searching' && (hasKey || status === 'stopped') && (
        <MenuItem icon={<Play size={15} />} onSelect={() => (close(), player.playFullSong())}>
          Play full song
        </MenuItem>
      )}
      {current && hasKey && (
        <MenuItem icon={<RefreshCw size={15} />} disabled={status === 'searching'} onSelect={() => (close(), void player.findAnotherVideo())}>
          Find another video
        </MenuItem>
      )}
      <MenuItem icon={<Link size={15} />} onSelect={() => (close(), askForYouTubeLink(track))}>
        Use a YouTube link…
      </MenuItem>
      {playing && !compact && (
        <MenuItem icon={<CircleStop size={15} />} onSelect={() => (close(), player.stopVideo())}>
          Stop video
        </MenuItem>
      )}
      {!hasKey && !compact && (
        <MenuItem icon={<KeyRound size={15} />} onSelect={() => (close(), player.setLyricsOpen(false), nav.push({ name: 'settings' }))}>
          Set up full songs…
        </MenuItem>
      )}
      {compact && (
        <>
          <MenuSeparator />
          <MenuItem icon={<ArrowUpRight size={15} />} onSelect={() => (close(), openInService(track, openIn))}>
            Open in {musicServices[openIn].name}
          </MenuItem>
          {more ? (
            MUSIC_SERVICES.filter((s) => s !== openIn).map((s) => (
              <MenuItem key={s} icon={<ServiceDot service={s} />} onSelect={() => (close(), openInService(track, s))}>
                Open in {musicServices[s].name}
              </MenuItem>
            ))
          ) : (
            <MenuItem icon={<ChevronDown size={15} />} onSelect={() => setMore(true)}>
              Open in another app…
            </MenuItem>
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------ Source badge ------------------------------ */

/** Lyrics view: where the sound comes from (YouTube, another app, …). */
export function SourceBadge({ track }: { track: Track }) {
  const mode = useStore(player.store, (s) => s.mode);
  const status = useStore(player.store, (s) => s.videoStatus);
  const video = useStore(player.store, (s) => s.video);
  const app = useStore(player.store, (s) => s.external?.app);
  const fullSongs = useStore(core.settings, (s) => s.fullSongs);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  if (mode === 'follow') {
    return (
      <span className="source-badge is-follow" data-testid="follow-badge" title={`Lyrics follow ${app ?? 'the other app'}. Control playback there or with the buttons below.`}>
        <Radio size={14} /> Following {app ?? 'another app'}
      </span>
    );
  }
  if (mode === 'local' || track.source === 'local') return null;
  if (status === 'searching') {
    return (
      <span className="source-badge is-busy">
        <Spinner size={12} /> Finding the full song…
      </span>
    );
  }
  const isYouTube = mode === 'youtube';
  if (!isYouTube && !fullSongs && status !== 'stopped') return null;
  return (
    <>
      <button
        ref={ref}
        className={`source-badge ${isYouTube ? 'is-youtube' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        data-testid={isYouTube ? 'youtube-badge' : 'full-song-badge'}
        title={isYouTube ? (video?.title ? `Playing “${video.title}” on YouTube` : 'Playing on YouTube') : 'Full song options'}
      >
        <YouTubeMark size={16} />
        {isYouTube ? 'YouTube' : status === 'stopped' ? 'Full song stopped' : 'Full song'}
        <ChevronDown size={13} />
      </button>
      <Popover anchor={ref} open={open} onClose={close} width={250} align="start">
        {isYouTube && video && (
          <>
            <MenuLabel>{video.channel ? `${video.title ?? 'YouTube'} · ${video.channel}` : (video.title ?? 'Playing on YouTube')}</MenuLabel>
            <MenuItem icon={<ArrowUpRight size={15} />} onSelect={() => (close(), bridge.app.openExternal(youtubeWatchUrl(video.id)))}>
              Watch on YouTube
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        <FullSongMenuItems track={track} close={close} />
      </Popover>
    </>
  );
}


player.onAskLink = askForYouTubeLink;
