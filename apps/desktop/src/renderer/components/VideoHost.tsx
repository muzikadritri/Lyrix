import { useStore } from '@lyrix/shared/react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { player } from '../lib/player';
import { setVideoRect } from '../lib/videoRect';
import { IconButton } from './Controls';
import { Maximize2, X, YouTubeMark } from './Icons';

/** YouTube asks for a player of at least 200×200 CSS pixels. */
const MIN = 200;

/**
 * Hosts the YouTube player for the whole app. The element never moves in
 * the DOM (moving an <iframe> reloads it); it is positioned over the video
 * slot in the lyrics view, or floats as a mini player above the player bar.
 * It sits above every other layer so nothing ever covers the video.
 */
export function VideoHost() {
  const visible = useStore(player.store, (s) => s.mode === 'youtube' && s.video !== null);
  const lyricsOpen = useStore(player.store, (s) => s.lyricsOpen);
  const track = useStore(player.store, (s) => s.track);
  const outer = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const want: 'hidden' | 'slot' | 'mini' = !visible ? 'hidden' : lyricsOpen ? 'slot' : 'mini';

  useEffect(() => {
    player.attachVideoHost(frame.current);
    return () => player.attachVideoHost(null);
  }, []);

  useLayoutEffect(() => {
    const el = outer.current!;
    const clear = () => {
      el.style.left = el.style.top = el.style.width = el.style.height = '';
    };
    if (want === 'hidden') {
      el.dataset.layout = 'hidden';
      clear();
      setVideoRect(null, null);
      return;
    }
    let raf = 0;
    let last = '';
    const tick = () => {
      const slot = want === 'slot' ? document.querySelector<HTMLElement>('[data-video-slot]') : null;
      let layout: 'slot' | 'mini' = 'mini';
      if (slot) {
        const r = slot.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          layout = 'slot';
          const w = Math.max(MIN, r.width);
          const h = Math.max(MIN, r.height);
          const key = `${r.left.toFixed(1)},${r.top.toFixed(1)},${w.toFixed(1)},${h.toFixed(1)}`;
          if (key !== last || el.dataset.layout !== 'slot') {
            last = key;
            el.dataset.layout = 'slot';
            el.style.left = `${r.left}px`;
            el.style.top = `${r.top}px`;
            el.style.width = `${w}px`;
            el.style.height = `${h}px`;
            setVideoRect({ left: r.left, top: r.top, right: r.left + w, bottom: r.top + h }, 'slot');
          }
        }
      }
      if (layout === 'mini') {
        if (el.dataset.layout !== 'mini') {
          el.dataset.layout = 'mini';
          clear();
          last = '';
        }
        const r = el.getBoundingClientRect();
        const key = `m${r.left},${r.top},${r.width},${r.height}`;
        if (key !== last) {
          last = key;
          setVideoRect({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }, 'mini');
        }
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [want]);

  return (
    <div ref={outer} className="video-host" data-testid="video-host" aria-hidden={!visible}>
      <div ref={frame} className="video-frame" />
      <div className="mini-bar" data-testid="mini-player">
        <YouTubeMark size={18} />
        <div className="mini-text">
          <span className="truncate">{track?.title}</span>
          <span className="truncate">{track?.artist}</span>
        </div>
        <IconButton label="Show lyrics (Ctrl+L)" size="sm" onClick={() => player.setLyricsOpen(true)} data-testid="mini-expand">
          <Maximize2 size={15} />
        </IconButton>
        <IconButton label="Close video (stops the song)" size="sm" onClick={() => player.stopVideo()} data-testid="mini-close">
          <X size={16} />
        </IconButton>
      </div>
    </div>
  );
}
