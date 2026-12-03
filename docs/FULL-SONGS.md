# Full songs, Spotify and YouTube Music (free)

Lyrix plays **full-length songs for free** and shows their synced lyrics. It
uses only the services' official players, so nothing is downloaded or copied.

| What | Where | Needs |
| --- | --- | --- |
| **Full songs via YouTube / YouTube Music** in Lyrix | Windows, iPhone, Android | Nothing (Lyrix's built-in key). Optional: your own free YouTube API key |
| **Spotify (free or Premium): lyrics for what Spotify plays** | Windows | Nothing. Just play music in Spotify |
| YouTube Music, YouTube or any other player in a browser: lyrics for what's playing | Windows | Nothing |
| **Open in Spotify / YouTube Music / Apple Music** | All | Nothing |
| Paste a YouTube or YouTube Music link for a song | All | Nothing (no key needed) |
| 30-second previews and sing-along mode | All | Nothing |

## How full songs work

When you open a song, Lyrix looks for it on YouTube (the music category) and
picks the best upload. It prefers the **album audio** that YouTube Music uses
("Artist - Topic"), because synced lyrics are timed to it. The song then plays in
**YouTube's official embedded player**, with YouTube's ads, as YouTube's terms
require. The player's clock drives the lyrics, so they stay in sync.

- **Windows:** the video shows next to the lyrics, or in a small floating player
  while you browse.
- **iPhone and Android:** the video shows above the lyrics. Tapping a line jumps
  the video there. YouTube's player has to stay visible while it plays, so closing
  the lyrics (or leaving the app) pauses the song; the mini player's play button
  opens the lyrics again and continues where you were.

Each song is searched only once. The match is remembered on that device.
If Lyrix picks the wrong video, use **Find another video** or **Use a YouTube
link…** in the song's menu (on the phone: the **⋯** button in the lyrics).
**Sing Along Instead** switches back to the sing-along timer for that song.

### The built-in key

Lyrix ships with a YouTube API key, so full songs work right after installing.
Everyone who uses Lyrix shares that key's daily quota (about 100 new song
searches a day in total). When it runs out, Lyrix falls back to previews and
sing-along until midnight Pacific time. If that happens often, add your own free
key below: it takes the built-in key's place on your device and gives you a
quota of your own.

### Get your own free YouTube API key (optional, about 5 minutes)

1. Open <https://console.cloud.google.com/> and sign in with any Google account.
   No billing account or credit card is needed.
2. Create a project (top bar → project picker → **New project**, any name, e.g. "Lyrix").
3. Open <https://console.cloud.google.com/apis/library/youtube.googleapis.com>
   and click **Enable** (YouTube Data API v3).
4. Go to **APIs & Services → Credentials → Create credentials → API key**. Copy the key.
5. Recommended: click the key → **API restrictions → Restrict key → YouTube Data API v3**
   → Save. Leave "Application restrictions" on **None**, so the same key works in
   Lyrix on Windows, iPhone and Android.
6. In Lyrix paste it and test it:
   - Windows: **Settings → Full songs → YouTube API key**, then **Test**.
   - iPhone / Android: **Settings → Full Songs → YouTube API Key**. Lyrix tests it when you save.

**Free limits:** Google gives every key 10,000 units per day, which is about
**100 new song searches a day**. Songs you've already played don't count again.
If the daily quota runs out, Lyrix falls back to previews and sing-along until
the quota resets at midnight Pacific time. Pasting YouTube links never uses quota.

The key is stored only on your device. It is never synced or sent anywhere
except Google's API.

### Without a key: paste a link

Copy a song's link in the YouTube or YouTube Music app (Share → Copy link), then in
Lyrix open the song and choose **⋯ → Use a YouTube Link…**. It plays in full with
synced lyrics and is remembered for that song. This uses no quota.

Links work too, for sharing or for Shortcuts / Tasker on the phone:

```
lyrix://song?q=<artist and title>&youtube=<YouTube or YouTube Music link or video id>
```

### How Lyrix identifies itself to YouTube

YouTube asks apps that embed its player to identify themselves through the HTTP
Referer header ("Embedded Player API Client Identity"), and refuses to play with
**error 153** otherwise. On iPhone and Android, Lyrix loads the player page with its
app ID as the address, so YouTube sees `https://app.lyrix.mobile`.

## Spotify on Windows: "Now playing"

Play a song in the **Spotify desktop app** (free or Premium). Lyrix shows a
**Now playing in Spotify** card. Open it and the synced lyrics follow Spotify's
position automatically, switching with every song.

This uses the Windows media controls (the same information as the volume flyout),
so it needs no Spotify login and no Spotify API access. It also works with
YouTube Music, YouTube, SoundCloud and others in Chrome, Edge or Firefox, and with
most other music players. You can turn it off in **Settings → Other apps →
Lyrics for what's playing**.

On iPhone and Android, apps can't read what another app is playing. Use **⋯ → Open
in Spotify** in the lyrics (or **Open in Another App…**), then sing along in Lyrix:
start the song, and tap a line to line up the lyrics. Pick the app the first
"Open in" entry uses in **Settings → Other Apps → Open Songs In**.

## Why not play Spotify itself inside Lyrix?

Since February 2026, Spotify's developer API requires the app's developer to
have **Spotify Premium**, and it is limited to 5 users per app. Full-track
playback through Spotify's SDKs has always required Premium for the listener as
well. That isn't free, so Lyrix uses the free routes above instead.

## What Lyrix will not do

Lyrix doesn't download songs, extract audio from YouTube or Spotify, block ads,
or play YouTube audio with the video hidden. That would break the services'
terms and copyright law. Everything Lyrix plays comes from the official players.
