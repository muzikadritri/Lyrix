Lyrix shows time-synced lyrics for any song on Windows, iPhone and Android. It's free, needs no account and no paid API keys.

## Downloads

| Device | File | Install |
| --- | --- | --- |
| **Windows 10 / 11** | `Lyrix-Setup.exe` | Run it. It installs for your user only and adds Start menu and desktop shortcuts. |
| **Windows, no install** | `Lyrix-Portable.exe` | A single file you start directly, from anywhere, even a USB stick. |
| **Android 7.0+** | `Lyrix.apk` | Open it on the phone, allow installing from that source, then tap **Install**. |
| **iPhone, iOS 16.4+** | `Lyrix-unsigned.ipa` | Sideload it for free with your Apple ID using [Sideloadly](https://sideloadly.io) or [AltStore](https://altstore.io) ([step by step](https://github.com/muzikadritri/Lyrix/blob/HEAD/docs/IOS.md#0-the-100-free-way-to-get-lyrix-on-your-iphone)). |

Nothing is code-signed with a paid certificate, so expect one warning on first install:

- **Windows** may say "Windows protected your PC". Click **More info → Run anyway**.
- **Android** (Play Protect) may say "Unknown app". Choose **Install anyway**. Unless the repository has the `ANDROID_KEYSTORE_*` secrets, the APK is signed with React Native's public debug key. Newer Lyrix builds still install over it ([signing with your own key](https://github.com/muzikadritri/Lyrix/blob/HEAD/docs/ANDROID.md)).
- **iPhone:** apps signed with a free Apple ID run for 7 days. Re-sign them in Sideloadly, or let AltStore refresh them over Wi-Fi.

Checksums (SHA-256) are attached: `SHA256SUMS.txt`, `Lyrix.apk.sha256` and `Lyrix-unsigned.ipa.sha256`.

## What's in it

- **Lyrics that follow the song** line by line, with karaoke fill, tap a line to jump, and a sync offset. Song info and charts come from Apple's free catalog, lyrics from [LRCLIB](https://lrclib.net).
- **Full songs, free**, through YouTube's official player: paste a YouTube or YouTube Music link, or add your own free YouTube API key to find the video automatically. The lyrics follow the video.
- **Spotify and co. on Windows:** Lyrix shows the lyrics of whatever Spotify, a browser or another player is playing ("Following Spotify").
- **Open in** Spotify, YouTube Music, YouTube or Apple Music from any song.
- **Favorites and playlists that sync** between Windows, iPhone and Android. The sync server is built into the Windows app ("Host sync on this PC"), so there's no cloud bill.
- Dark and light themes, with the same design on every platform.

Lyrix never downloads audio, extracts it from YouTube or Spotify, or blocks ads. Details are in [docs/FULL-SONGS.md](https://github.com/muzikadritri/Lyrix/blob/HEAD/docs/FULL-SONGS.md).
