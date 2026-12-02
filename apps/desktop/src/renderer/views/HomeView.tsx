import { favoritesList, greeting, nowPlayingKey, type Track } from '@lyrix/shared';
import { useStore } from '@lyrix/shared/react';
import { Artwork } from '../components/Artwork';
import { Button } from '../components/Controls';
import { FolderOpen, MicVocal, Play, Search } from '../components/Icons';
import { NowPlayingCard, useNowPlaying } from '../components/NowPlaying';
import { ErrorState, SectionHeader, SkeletonCards } from '../components/States';
import { Shelf, TrackCard } from '../components/Tracks';
import { openAudioFile } from '../lib/actions';
import { core } from '../lib/core';
import { useAsync } from '../lib/hooks';
import { focusSearch, nav } from '../lib/nav';
import { player } from '../lib/player';

const COUNTRY_NAMES: Record<string, string> = {
  US: 'United States', GB: 'United Kingdom', DE: 'Germany', FR: 'France', CA: 'Canada', AU: 'Australia', JP: 'Japan', BR: 'Brazil',
  MX: 'Mexico', ES: 'Spain', IT: 'Italy', NL: 'Netherlands', SE: 'Sweden', AL: 'Albania', XK: 'Kosovo', CH: 'Switzerland', AT: 'Austria', IN: 'India', KR: 'South Korea',
};

function ContinueCard({ track }: { track: Track }) {
  return (
    <button className="continue-card" onClick={() => player.open(track, { showLyrics: true })} data-testid="continue-card">
      <div className="continue-bg" aria-hidden="true">
        {track.artworkUrl && <img src={track.artworkUrl} alt="" />}
      </div>
      <Artwork track={track} size={96} radius="14px" eager />
      <div className="continue-text">
        <span className="eyebrow">Pick up where you left off</span>
        <span className="continue-title truncate">{track.title}</span>
        <span className="continue-sub truncate">{track.artist}</span>
      </div>
      <span className="continue-cta">
        <MicVocal size={16} /> Lyrics
      </span>
    </button>
  );
}

function WelcomeCard() {
  return (
    <div className="welcome-card">
      <div className="welcome-text">
        <span className="eyebrow">Welcome to Lyrix</span>
        <h2>Every word, right on time.</h2>
        <p>Find any song and follow its lyrics line by line — or open a track from your PC and watch the words light up as it plays.</p>
        <div className="welcome-actions">
          <Button variant="primary" icon={<Search size={16} />} onClick={() => (nav.push({ name: 'search' }), focusSearch())}>
            Search songs
          </Button>
          <Button variant="secondary" icon={<FolderOpen size={16} />} onClick={() => void openAudioFile()}>
            Open audio file
          </Button>
        </div>
      </div>
      <div className="welcome-art" aria-hidden="true">
        <span className="wl wl-1" />
        <span className="wl wl-2">
          <i />
        </span>
        <span className="wl wl-3" />
        <span className="wl wl-4" />
      </div>
    </div>
  );
}

export function HomeView() {
  const country = useStore(core.settings, (s) => s.country);
  const recents = useStore(core.library, (s) => s.recents);
  const favorites = useStore(core.library, favoritesList);
  const session = useStore(core.session);
  const chart = useAsync((signal) => core.music.topSongs({ limit: 24, signal }), [country]);
  const name = session?.user.displayName.split(' ')[0];
  const np = useNowPlaying();
  const last = recents[0]?.track;
  // Don't show the same song twice (now playing in Spotify + "pick up where you left off").
  const sameAsNowPlaying = Boolean(np && last && nowPlayingKey(np) === nowPlayingKey(last));

  return (
    <div className="page home" data-testid="view-home">
      <header className="page-header">
        <div>
          <h1>
            {greeting()}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="page-sub">What are we singing today?</p>
        </div>
      </header>

      <NowPlayingCard />
      {last ? !sameAsNowPlaying && <ContinueCard track={last} /> : !np && <WelcomeCard />}

      <section className="section">
        <SectionHeader
          title="Top songs"
          subtitle={`Most played on Apple Music · ${COUNTRY_NAMES[country] ?? country}`}
          action={
            chart.status === 'success' && chart.data.length > 0 ? (
              <Button size="sm" variant="ghost" icon={<Play size={14} fill="currentColor" />} onClick={() => player.open(chart.data[0]!, { queue: chart.data, showLyrics: true })}>
                Start from #1
              </Button>
            ) : undefined
          }
        />
        {chart.status === 'error' && !chart.data ? (
          <ErrorState message={chart.error} onRetry={chart.reload} />
        ) : !chart.data ? (
          <SkeletonCards count={12} />
        ) : (
          <div className="card-grid">
            {chart.data.slice(0, 18).map((t, i) => (
              <TrackCard key={t.id} track={t} queue={chart.data} rank={i + 1} />
            ))}
          </div>
        )}
      </section>

      {recents.length > 1 && (
        <section className="section">
          <SectionHeader
            title="Recently viewed"
            action={
              <Button size="sm" variant="ghost" onClick={() => core.clearRecents()}>
                Clear
              </Button>
            }
          />
          <Shelf>
            {recents.slice(0, 12).map((r) => (
              <TrackCard key={r.track.id} track={r.track} queue={recents.map((x) => x.track)} />
            ))}
          </Shelf>
        </section>
      )}

      {favorites.length > 0 && (
        <section className="section">
          <SectionHeader
            title="Your favorites"
            action={
              <Button size="sm" variant="ghost" onClick={() => nav.push({ name: 'library', tab: 'favorites' })}>
                See all
              </Button>
            }
          />
          <Shelf>
            {favorites.slice(0, 12).map((f) => (
              <TrackCard key={f.id} track={f.track} queue={favorites.map((x) => x.track)} />
            ))}
          </Shelf>
        </section>
      )}
    </div>
  );
}
