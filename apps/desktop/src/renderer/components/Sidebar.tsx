import { formatRelative, initials, playlistsList } from '@lyrix/shared';
import { useStore, useSyncStatus } from '@lyrix/shared/react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { core } from '../lib/core';
import { nav, navStore, type Route } from '../lib/nav';
import { openAudioFile } from '../lib/actions';
import { Mosaic } from './Artwork';
import { Cloud, CloudOff, FolderOpen, Heart, House, Library, ListMusic, Plus, Search, Settings } from './Icons';
import { playlistEditor } from './TrackActions';

function NavItem({ icon, label, active, onClick, compact, trailing, testId }: { icon: ReactNode; label: string; active: boolean; onClick: () => void; compact: boolean; trailing?: ReactNode; testId?: string }) {
  return (
    <button data-testid={testId} className={`nav-item ${active ? 'is-active' : ''}`} onClick={onClick} title={compact ? label : undefined} aria-current={active ? 'page' : undefined}>
      {active && <motion.span layoutId="nav-pill" className="nav-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
      <span className="nav-icon">{icon}</span>
      {!compact && <span className="nav-label">{label}</span>}
      {!compact && trailing}
    </button>
  );
}

function AccountChip({ compact }: { compact: boolean }) {
  const session = useStore(core.session);
  const status = useSyncStatus(core.sync);
  const active = useStore(navStore, (s) => s.stack[s.index]!.name === 'account');
  const subtitle = !session
    ? 'Sign in to sync'
    : status.state === 'syncing'
      ? 'Syncing…'
      : status.state === 'error'
        ? status.offline
          ? 'Offline — changes saved'
          : 'Sync paused'
        : `Synced ${formatRelative(status.state === 'idle' ? status.lastSyncedAt : null)}`;
  return (
    <button data-testid="nav-account" className={`account-chip ${active ? 'is-active' : ''}`} onClick={() => nav.push({ name: 'account' })} title={compact ? (session?.user.displayName ?? 'Account') : undefined}>
      <span className={`avatar ${session ? '' : 'is-guest'}`}>{session ? initials(session.user.displayName) : <Cloud size={16} />}</span>
      {!compact && (
        <span className="account-text">
          <span className="account-name truncate">{session ? session.user.displayName : 'Guest'}</span>
          <span className={`account-sub truncate ${status.state === 'error' ? 'is-warn' : ''}`}>
            {status.state === 'error' && <CloudOff size={12} />}
            {subtitle}
          </span>
        </span>
      )}
    </button>
  );
}

export function Sidebar({ compact }: { compact: boolean }) {
  const route = useStore(navStore, (s) => s.stack[s.index]!);
  const playlists = useStore(core.library, playlistsList);
  const favCount = useStore(core.library, (s) => Object.values(s.favorites).filter((f) => !f.deleted).length);
  const is = (r: Route['name']) => route.name === r;

  return (
    <aside className={`sidebar ${compact ? 'is-compact' : ''}`}>
      <nav className="nav-group" aria-label="Main">
        <NavItem compact={compact} icon={<House size={19} />} label="Home" testId="nav-home" active={is('home')} onClick={() => nav.push({ name: 'home' })} />
        <NavItem compact={compact} icon={<Search size={19} />} label="Search" testId="nav-search" active={is('search')} onClick={() => nav.push({ name: 'search' })} />
        <NavItem
          compact={compact}
          icon={<Heart size={19} />}
          label="Favorites" testId="nav-favorites"
          active={is('library') && (route as { tab?: string }).tab !== 'playlists'}
          onClick={() => nav.push({ name: 'library', tab: 'favorites' })}
          trailing={favCount > 0 ? <span className="nav-count">{favCount}</span> : undefined}
        />
        <NavItem
          compact={compact}
          icon={<Library size={19} />}
          label="Playlists" testId="nav-playlists"
          active={is('library') && (route as { tab?: string }).tab === 'playlists'}
          onClick={() => nav.push({ name: 'library', tab: 'playlists' })}
        />
      </nav>

      <div className="nav-section">
        {!compact && (
          <div className="nav-section-head">
            <span>Your playlists</span>
            <button className="icon-btn icon-btn-sm" aria-label="New playlist" title="New playlist" onClick={() => playlistEditor.create()}>
              <Plus size={16} />
            </button>
          </div>
        )}
        <div className="nav-playlists">
          {compact && (
            <button className="nav-item" title="New playlist" onClick={() => playlistEditor.create()}>
              <span className="nav-icon">
                <Plus size={19} />
              </span>
            </button>
          )}
          {playlists.length === 0 && !compact && (
            <button className="nav-empty" onClick={() => playlistEditor.create()}>
              <ListMusic size={16} />
              <span>Create your first playlist</span>
            </button>
          )}
          {playlists.map((p) => {
            const active = route.name === 'playlist' && route.id === p.id;
            return (
              <button key={p.id} data-testid="nav-playlist" className={`nav-playlist ${active ? 'is-active' : ''}`} onClick={() => nav.push({ name: 'playlist', id: p.id })} title={p.name}>
                <Mosaic tracks={p.tracks} size={compact ? 36 : 32} />
                {!compact && (
                  <span className="nav-pl-text">
                    <span className="truncate">{p.name}</span>
                    <span className="nav-pl-sub">{p.tracks.length} {p.tracks.length === 1 ? 'song' : 'songs'}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="sidebar-foot">
        <NavItem compact={compact} icon={<FolderOpen size={19} />} label="Open audio file" testId="nav-open-file" active={false} onClick={() => void openAudioFile()} />
        <NavItem compact={compact} icon={<Settings size={19} />} label="Settings" testId="nav-settings" active={is('settings')} onClick={() => nav.push({ name: 'settings' })} />
        <AccountChip compact={compact} />
      </div>
    </aside>
  );
}
