import { useStore } from '@lyrix/shared/react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { FileMusic } from './components/Icons';
import { Toasts } from './components/Overlays';
import { YouTubeLinkDialog } from './components/FullSong';
import { openNowPlaying } from './components/NowPlaying';
import { PlayerBar, usePlayerBarVisible } from './components/PlayerBar';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/TitleBar';
import { PlaylistEditorDialog } from './components/TrackActions';
import { VideoHost } from './components/VideoHost';
import { openAudioFile, openAudioPath } from './lib/actions';
import { bridge, type AppInfo } from './lib/bridge';
import { core } from './lib/core';
import { useMediaQuery } from './lib/hooks';
import { focusSearch, nav, navStore, routeKey, type Route } from './lib/nav';
import { nowPlayingStore } from './lib/nowplaying';
import { player } from './lib/player';
import { useThemeSync } from './lib/theme';
import { AccountView } from './views/AccountView';
import { HomeView } from './views/HomeView';
import { LibraryView } from './views/LibraryView';
import { LyricsView } from './views/LyricsView';
import { PlaylistView } from './views/PlaylistView';
import { SearchView } from './views/SearchView';
import { SettingsView } from './views/SettingsView';

function View({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomeView />;
    case 'search':
      return <SearchView />;
    case 'library':
      return <LibraryView tab={route.tab} />;
    case 'playlist':
      return <PlaylistView id={route.id} />;
    case 'settings':
      return <SettingsView />;
    case 'account':
      return <AccountView />;
  }
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

/** Global keyboard + mouse shortcuts. */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (player.state.lyricsOpen) player.setLyricsOpen(false);
        if (nav.current().name !== 'search') nav.push({ name: 'search' });
        focusSearch();
      } else if (ctrl && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        const np = nowPlayingStore.getState();
        if (!player.state.track && np && core.settings.getState().followNowPlaying) openNowPlaying(np);
        else player.setLyricsOpen(!player.state.lyricsOpen);
      } else if (ctrl && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        void openAudioFile();
      } else if (ctrl && e.key === ',') {
        e.preventDefault();
        nav.push({ name: 'settings' });
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        if (player.state.lyricsOpen) player.setLyricsOpen(false);
        else nav.back();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        nav.forward();
      } else if (e.key === 'Escape' && player.state.lyricsOpen && !e.defaultPrevented) {
        player.setLyricsOpen(false);
      } else if (!isTyping(e.target) && !ctrl && !e.altKey) {
        if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault();
          player.toggle();
        } else if (player.state.lyricsOpen && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          e.preventDefault();
          player.skip(e.key === 'ArrowLeft' ? -5000 : 5000);
        }
      }
    };
    // Mouse back / forward buttons.
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault();
        if (player.state.lyricsOpen) player.setLyricsOpen(false);
        else nav.back();
      } else if (e.button === 4) {
        e.preventDefault();
        nav.forward();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouse);
    };
  }, []);
}

export function App({ info }: { info: AppInfo }) {
  const settings = useStore(core.settings);
  useThemeSync(settings, info.supportsMaterial);
  const compact = useMediaQuery('(max-width: 1099px)');
  const { stack, index, direction } = useStore(navStore);
  const route = stack[index]!;
  const lyricsOpen = useStore(player.store, (s) => s.lyricsOpen && s.track !== null);
  const hasTrack = usePlayerBarVisible();
  const [dropping, setDropping] = useState(false);
  useShortcuts();

  // OS file drag & drop, "Open with Lyrix", and second launches with a file.
  useEffect(() => {
    const offDrop = bridge.media.onDragDrop({
      hover: setDropping,
      drop: (paths) => {
        const audio = paths.find((p) => bridge.media.isAudioPath(p));
        if (audio) void openAudioPath(audio);
      },
    });
    const offOpen = bridge.media.onOpenFile((path) => void openAudioPath(path));
    void bridge.media.takeLaunchFiles().then((files) => {
      if (files[0]) void openAudioPath(files[0]);
    });
    return () => {
      offDrop();
      offOpen();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className={`app ${compact ? 'is-compact' : ''} ${hasTrack ? 'has-player' : ''}`}>
        <TitleBar compact={compact} />
        <div className="app-body">
          <Sidebar compact={compact} />
          <main className="content" id="content">
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motion.div
                key={routeKey(route)}
                className="content-scroll"
                custom={direction}
                initial={{ opacity: 0, x: direction * 18 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -12, transition: { duration: 0.12 } }}
                transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.8 }}
              >
                <View route={route} />
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
        <PlayerBar />
        <AnimatePresence>{lyricsOpen && <LyricsView key="lyrics" />}</AnimatePresence>
        <AnimatePresence>
          {dropping && (
            <motion.div className="drop-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="drop-card">
                <FileMusic size={34} />
                <strong>Drop to play with lyrics</strong>
                <span>MP3, M4A, FLAC, WAV or OGG</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <Toasts />
        <PlaylistEditorDialog />
        <YouTubeLinkDialog />
        <VideoHost />
      </div>
    </MotionConfig>
  );
}
