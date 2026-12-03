# Lyrix for Windows: install, build & configure

The Windows app lives in `apps/desktop`. It is a **Tauri 2** app: a Rust backend
(`src-tauri/`) plus a React + TypeScript UI (`src/renderer/`) rendered by the
system **WebView2** (Microsoft Edge's engine, built into Windows 10 and 11).
Compared with Electron, the installer is small (a few MB instead of ~100 MB),
memory use is low and it starts quickly.

| You want | Use |
| --- | --- |
| Install Lyrix | `Lyrix-Setup.exe` |
| Run without installing (USB stick, no admin rights) | `Lyrix-Portable.exe` |
| Develop with hot reload | `npm run desktop:dev` |
| Build both `.exe` files yourself | `npm run desktop:dist` on Windows, or GitHub Actions |

## 1. Download (free)

1. Open the **[latest release](https://github.com/muzikadritri/Lyrix/releases/latest)** and download **`Lyrix-Setup.exe`** (installer)
   and/or **`Lyrix-Portable.exe`**. No GitHub account is needed.
2. Builds of every commit are also on GitHub under **Actions → Windows build →** a green
   run **→ Artifacts** (`Lyrix-Setup`, `Lyrix-Portable`; unzip them, and you need to be
   signed in to GitHub).

Pushing a tag such as `v1.0.0` builds both files and attaches them to that **GitHub Release**.
Every build in that workflow is installed silently on a clean Windows runner,
launched and UI-tested (search → open a song → synced lyrics play) before it is
uploaded. The screenshots from that test are in the **`windows-screenshots`** artifact.

### "Windows protected your PC"

The `.exe` files are not code-signed, because a code-signing certificate costs
money. SmartScreen may therefore warn the first time you run them: click
**More info → Run anyway**. You can check a download against the build log: the
workflow prints the SHA-256 of both files.

## 2. Install

**Installer (`Lyrix-Setup.exe`):**

- Installs for the current user (no admin prompt) into `%LOCALAPPDATA%\Lyrix`.
- Adds Start-menu and desktop shortcuts and an entry in **Settings → Apps** for uninstalling.
- If WebView2 is missing (rare: only some older Windows 10 installs), the installer
  downloads and installs it automatically. Windows 11 always has it.
- Silent install for scripts: `Lyrix-Setup.exe /S`.

**Portable (`Lyrix-Portable.exe`):** a single file. Put it anywhere and run it.
It needs WebView2, which every Windows 11 PC and every up-to-date Windows 10 PC has.

Both versions keep your library and settings in `%APPDATA%\app.lyrix.desktop`, so
you can switch between them without losing anything. Uninstalling leaves that
folder in place. Delete it to remove your data too.

## 3. Using Lyrix on Windows

- **Frameless window** with its own title bar, search field and window buttons.
  Snap layouts work (hover the maximize button), and the window remembers its size
  and position. On Windows 11 you can pick **Mica**, **Acrylic** or a solid
  background in Settings → Appearance.
- **Tray icon:** with Settings → Windows → "Keep running in the tray" on, closing the
  window keeps Lyrix playing in the notification area. Starting Lyrix a second time focuses the open window.
- **Media keys** and the Windows media flyout control playback. The taskbar button
  shows song progress.
- **Local files:** File → Open (Ctrl+O), drag and drop, or "Open with → Lyrix" for
  MP3, FLAC, M4A/AAC, OGG/Opus and WAV. Embedded tags and cover art are read, and
  the real audio position drives the lyrics.

| Shortcut | Action |
| --- | --- |
| Ctrl+K | Search |
| Ctrl+L | Show / hide lyrics |
| Ctrl+O | Open an audio file |
| Ctrl+, | Settings |
| Space | Play / pause |
| ← / → (lyrics open) | Back / forward 5 s |
| Alt+← / Alt+→ | Navigate back / forward |
| Esc | Close lyrics or dialogs |

## 4. Sync with your iPhone (free)

**Settings → Account & sync → Host sync on this PC.** Lyrix starts its built-in sync server
(Rust, `crates/lyrix-sync`) on port **8787** and shows the address to enter on the
iPhone, for example `http://192.168.1.20:8787`. Allow Lyrix on **private networks**
when Windows Firewall asks. The full guide, including sync away from home with
Tailscale, is in [SYNC-SERVER.md](SYNC-SERVER.md).

## 5. Build it yourself

### Prerequisites (one time)

1. **Node.js 22.13 or newer**: <https://nodejs.org>
2. **Rust** (stable): <https://rustup.rs>. Choose the default `x86_64-pc-windows-msvc` toolchain.
3. **Microsoft C++ Build Tools**: install "Desktop development with C++" from
   <https://visualstudio.microsoft.com/visual-cpp-build-tools/>.
4. WebView2 is already on Windows 10 (current) and 11.

All of these are free. See also Tauri's prerequisites page:
<https://tauri.app/start/prerequisites/>.

### Commands

```powershell
git clone https://github.com/muzikadritri/Lyrix.git
cd Lyrix
npm install

npm run desktop:dev       # development: Vite hot reload + Rust backend
npm run desktop:dist      # release build + NSIS installer
```

`desktop:dist` produces:

| File | Rename to |
| --- | --- |
| `target\release\bundle\nsis\Lyrix_1.0.0_x64-setup.exe` | `Lyrix-Setup.exe` |
| `target\release\Lyrix.exe` | `Lyrix-Portable.exe` |

The first Rust build takes a few minutes. Later builds are incremental.

To pre-fill a sync server address in the sign-in form, set it at build time:

```powershell
$env:LYRIX_SYNC_URL = "http://192.168.1.20:8787"; npm run desktop:dist
```

### GitHub Actions (no Windows PC needed)

`.github/workflows/windows.yml` runs on `windows-latest` for every push that touches
the desktop app or the shared code, and on demand (**Run workflow**):

1. `npm ci` and a TypeScript check
2. `tauri build --bundles nsis`, then renames the files to `Lyrix-Setup.exe` and `Lyrix-Portable.exe`
3. a silent install, then a UI smoke test of the installed app through WebView2's
   DevTools protocol (`scripts/desktop-smoke-test.mjs`): home loads, search finds a
   song, synced lyrics advance, screenshots are taken, and any script error fails
   the build
4. a launch check of the portable `.exe`
5. upload of the artifacts, plus a GitHub Release for `v*` tags

Actions minutes are free for public repositories.

## 6. Project layout

```
apps/desktop/
├── src/renderer/          React UI (views, components, styles, player)
├── src-tauri/
│   ├── tauri.conf.json    window, CSP, bundle and installer settings
│   ├── capabilities/      which Tauri APIs the UI may call
│   ├── icons/             app and installer icons (generated by `npm run brand:render`)
│   └── src/
│       ├── lib.rs         app setup, plugins, commands
│       ├── shell.rs       window chrome: Mica/Acrylic, tray, taskbar progress
│       ├── storage.rs     JSON key-value store with atomic writes
│       ├── http.rs        music/lyrics HTTP client (reqwest, host allowlist)
│       ├── media.rs       local audio files and tag reading (lofty)
│       └── sync_host.rs   the built-in sync server
├── scripts/screenshots.mjs  UI screenshots with demo data (no network)
└── vite.config.mts
```

## 7. Troubleshooting

| Problem | Fix |
| --- | --- |
| "Windows protected your PC" | More info → Run anyway (unsigned build, see above) |
| The window doesn't open, or stays blank | Install or repair the WebView2 Runtime: <https://developer.microsoft.com/microsoft-edge/webview2/> |
| The iPhone can't reach "Host sync on this PC" | Same Wi-Fi? Firewall prompt allowed for private networks? On the iPhone: Settings → Lyrix → Local Network on |
| Search shows "offline" | Lyrix needs internet access to `itunes.apple.com` and `lrclib.net`. Your library and local files keep working offline |
| Start over | Quit Lyrix and delete `%APPDATA%\app.lyrix.desktop` |
| Build error `link.exe not found` | Install the C++ Build Tools (prerequisite 3) |
