import { useStore } from '@lyrix/shared/react';
import { useEffect, useRef, useState } from 'react';
import { bridge } from '../lib/bridge';
import { nav, navStore, searchStore } from '../lib/nav';
import { player } from '../lib/player';
import { Kbd } from './Controls';
import { ChevronLeft, ChevronRight, GlyphClose, GlyphMaximize, GlyphMinimize, GlyphRestore, LogoMark, Search, X } from './Icons';

export function TitleBar({ compact }: { compact: boolean }) {
  const [maximized, setMaximized] = useState(false);
  const [focused, setFocused] = useState(true);
  const { index, stack } = useStore(navStore);
  const route = stack[index]!;
  const query = useStore(searchStore, (s) => s.query);
  const focusToken = useStore(searchStore, (s) => s.focusToken);
  const lyricsOpen = useStore(player.store, (s) => s.lyricsOpen);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void bridge.window.isMaximized().then(setMaximized);
    const a = bridge.window.onMaximizedChange(setMaximized);
    const b = bridge.window.onFocusChange(setFocused);
    return () => {
      a();
      b();
    };
  }, []);

  useEffect(() => {
    if (focusToken === 0) return;
    input.current?.focus();
    input.current?.select();
  }, [focusToken]);

  const onQuery = (q: string) => {
    searchStore.setState((s) => ({ ...s, query: q }));
    if (route.name !== 'search') nav.push({ name: 'search' });
    if (lyricsOpen) player.setLyricsOpen(false);
  };

  return (
    <header data-tauri-drag-region className={`titlebar ${focused ? '' : 'is-blurred'} ${compact ? 'is-compact' : ''} ${lyricsOpen ? 'is-immersive' : ''}`}>
      <div className="tb-brand" data-tauri-drag-region>
        <LogoMark size={22} />
        {!compact && (
          <span className="tb-wordmark" data-tauri-drag-region>
            Lyrix
          </span>
        )}
      </div>
      <div className="tb-nav">
        <button className="tb-btn" aria-label="Back (Alt+Left)" title="Back (Alt+Left)" disabled={index === 0 && !lyricsOpen} onClick={() => (lyricsOpen ? player.setLyricsOpen(false) : nav.back())}>
          <ChevronLeft size={18} />
        </button>
        <button className="tb-btn" aria-label="Forward (Alt+Right)" title="Forward (Alt+Right)" disabled={index >= stack.length - 1} onClick={() => nav.forward()}>
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="tb-search-wrap" data-tauri-drag-region>
        <label className="tb-search">
          <Search size={15} className="tb-search-icon" />
          <input
            ref={input}
            data-testid="search-input"
            type="search"
            spellCheck={false}
            placeholder="Search songs, artists or a line of lyrics"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onFocus={() => query && route.name !== 'search' && nav.push({ name: 'search' })}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent('lyrix:search-key', { detail: e.key }));
              } else if (e.key === 'Escape') {
                if (query) onQuery('');
                else input.current?.blur();
              }
            }}
          />
          {query ? (
            <button className="tb-clear" aria-label="Clear search" onClick={() => (onQuery(''), input.current?.focus())}>
              <X size={14} />
            </button>
          ) : (
            <span className="tb-kbd">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
            </span>
          )}
        </label>
      </div>
      <div className="tb-drag" data-tauri-drag-region />
      <div className="tb-controls">
        <button className="caption-btn" aria-label="Minimize" title="Minimize" onClick={() => bridge.window.minimize()}>
          <GlyphMinimize />
        </button>
        <button className="caption-btn" aria-label={maximized ? 'Restore' : 'Maximize'} title={maximized ? 'Restore Down' : 'Maximize'} onClick={() => bridge.window.toggleMaximize()}>
          {maximized ? <GlyphRestore /> : <GlyphMaximize />}
        </button>
        <button className="caption-btn caption-close" aria-label="Close" title="Close" onClick={() => bridge.window.close()}>
          <GlyphClose />
        </button>
      </div>
    </header>
  );
}
