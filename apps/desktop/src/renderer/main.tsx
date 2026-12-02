import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bridge, type AppInfo } from './lib/bridge';
import { core, setHttpClient } from './lib/core';
import { installNowPlaying } from './lib/nowplaying';
import { player } from './lib/player';
import { installStaticTokens } from './lib/theme';
import './styles/app.css';

async function boot() {
  installStaticTokens();
  let info: AppInfo;
  try {
    info = await bridge.app.info();
  } catch {
    info = { version: __APP_VERSION__, fixtures: false, platform: 'unknown', supportsMaterial: false, dataDir: '', tauri: '-' };
  }
  if (info.fixtures) {
    // Demo / test mode: serve the bundled fictional catalogue instead of the network.
    const { createFixtureHttpClient } = await import('@lyrix/shared/fixtures');
    setHttpClient(createFixtureHttpClient(140));
  }
  await core.init();
  if (info.fixtures) {
    // Demo data includes a fake YouTube player and a test API key.
    player.setFakeVideo(true);
    const { FIXTURE_YOUTUBE_KEYS } = await import('@lyrix/shared/fixtures');
    if (!core.settings.getState().youtubeApiKey) core.updateSettings({ youtubeApiKey: FIXTURE_YOUTUBE_KEYS.valid });
  }
  installNowPlaying();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App info={info} />
    </StrictMode>,
  );

  // The native window starts hidden; reveal it once the first frame is painted
  // so users never see a blank or white flash.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      document.documentElement.classList.add('is-ready');
      void bridge.window.show();
    }),
  );
  window.addEventListener('beforeunload', () => void core.flush());
}

void boot();
